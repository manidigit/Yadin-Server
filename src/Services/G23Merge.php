<?php
declare(strict_types=1);
namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;

final class G23Merge
{
    private const HASH = 'ec7871501527c9e05f453abfced4197b3ff2168539eb504398e526a220eb08c4';
    private array $ids = [], $categories = [], $queries = [];

    private function __construct(private PDO $db) {}

    private static function check(bool $ok, string $where): void
    {
        if (!$ok) throw new ApiException('G23_CONFLICT', 'G23: '.$where, 409);
    }

    public static function run(PDO $db, array $in, int $actor): array
    {
        $mode = $in['mode'] ?? '';
        self::check(in_array($mode, ['apply','undo'], true) && ($in['confirm'] ?? '') === 'G23-'.$mode, 'confirmation');
        $zip = base64_decode((string)($in['zip'] ?? ''), true);
        self::check(is_string($zip) && hash('sha256',$zip) === self::HASH, 'archive');
        // Fixed layout, verified before inflation. No general archive parser.
        $data = gzinflate(substr($zip,43,1484689),7184324);
        self::check(is_string($data) && strlen($data) === 7184324, 'payload');
        unset($zip);
        return (new self($db))->execute($data,$actor,$mode === 'undo');
    }

    private function execute(string $data,int $actor,bool $undo): array
    {
        $db = $this->db;
        $db->exec('CREATE TABLE IF NOT EXISTS g23_restore (
            seq INT PRIMARY KEY, before_rows MEDIUMBLOB NOT NULL, after_hash CHAR(64) NOT NULL
        ) ENGINE=InnoDB');
        $db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $db->beginTransaction();
        try {
            $rev = $db->query('SELECT revision_number,seed_version FROM vocabulary_revisions ORDER BY revision_number DESC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
            self::check($rev && ($undo ? $rev['seed_version']==='g23_apply' : (int)$rev['revision_number']===148), 'revision');
            $next = VocabularyPublisherService::nextRevisionNumber((int)$rev['revision_number']);
            $this->ids = $db->query('SELECT public_id,id FROM concepts WHERE owner_user_id IS NULL FOR UPDATE')->fetchAll(PDO::FETCH_KEY_PAIR);
            $this->categories = $db->query('SELECT public_id,id FROM categories WHERE owner_user_id IS NULL FOR UPDATE')->fetchAll(PDO::FETCH_KEY_PAIR);
            $lines = explode("\n",rtrim($data,"\n"));
            // Existing words release their old text before new words claim it.
            $groups = [[],[],[],[],[]];
            foreach ($lines as $i=>$line) {
                [$t,,$old] = json_decode($line,true,32,JSON_THROW_ON_ERROR);
                $groups[match($t){'concepts'=>$old===null?1:0,'contents'=>2,'translations'=>3,'concept_relations'=>4}][]=$i;
            }
            $chunks=[];
            foreach ($groups as $g) foreach (array_chunk($g,400) as $chunk) $chunks[]=$chunk;
            foreach ($undo ? array_reverse($chunks,true) : $chunks as $seq=>$chunk) {
                $batch=[];
                foreach ($chunk as $i) {
                    [$t,$u,$a,$b]=json_decode($lines[$i],true,32,JSON_THROW_ON_ERROR);
                    $batch[$u]=[$this->fields($a),$this->fields($b)];
                }
                $this->batch($seq,$t,$batch,$undo);
                if ($t==='concepts' && !$undo && $a===null) {
                    foreach ($this->rows($t,$batch) as $u=>$r) $this->ids[$u]=$r['id'];
                }
            }
            if (!$undo) $this->integrity();
            $tag=$undo?'g23_undo':'g23_apply';
            $db->prepare("INSERT INTO vocabulary_revisions(revision_number,seed_version,concept_count,changelog_fa,changelog_en,created_by)
                SELECT ?,?,COUNT(*),?,?,? FROM concepts WHERE owner_user_id IS NULL AND language_code='es' AND status='published' AND active=1 AND deleted_at IS NULL")
                ->execute([$next,$tag,$undo?'بازگشت G23':'اصلاح واژه‌ها و ترجمه‌های G23',$tag,$actor]);
            $id=(int)$db->lastInsertId();
            // Rehydrate both directions, including untouched endpoints of changed edges.
            $n=$db->exec("INSERT INTO vocabulary_changes(revision_id,concept_id,concept_public_id,operation)
                SELECT $id,id,public_id,IF(status='published' AND active=1 AND deleted_at IS NULL,'upsert','delete')
                FROM concepts WHERE owner_user_id IS NULL AND status<>'draft'");
            self::check($n>0,'publication');
            $db->commit();
            return ['revision'=>$next,'rows'=>count($lines),'published'=>$n];
        } catch (\Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

    private function fields(?array $r): ?array
    {
        if ($r===null) return null;
        foreach (['concept_uuid'=>'concept_id','primary_category_uuid'=>'primary_category_id','es_public_id'=>'es_id','fa_public_id'=>'fa_id',
            'source_concept_public_id'=>'source_concept_id','target_concept_public_id'=>'target_concept_id'] as $k=>$col) {
            if (!array_key_exists($k,$r)) continue;
            $map=$k==='primary_category_uuid'?$this->categories:$this->ids;
            self::check($r[$k]===null || isset($map[$r[$k]]),'reference '.$k);
            $r[$col]=$r[$k]===null?null:$map[$r[$k]];
            if (str_ends_with($k,'_uuid')) unset($r[$k]);
        }
        return $r;
    }

    private function rows(string $t,array $batch): array
    {
        $args=implode(',',array_fill(0,count($batch),'?'));
        $scope=$t==='contents'?' AND concept_id IN (SELECT id FROM concepts WHERE owner_user_id IS NULL)':' AND owner_user_id IS NULL';
        $s=$this->db->prepare("SELECT * FROM $t WHERE public_id IN ($args)$scope ORDER BY public_id FOR UPDATE");
        $s->execute(array_keys($batch));
        $out=[];
        while ($r=$s->fetch(PDO::FETCH_ASSOC)) $out[$r['public_id']]=$r;
        return $out;
    }

    private function matches(?array $row,?array $expected,string $u): void
    {
        self::check(($row===null)===($expected===null),$u);
        foreach ($expected??[] as $k=>$v) {
            self::check(array_key_exists($k,$row) && ($row[$k]===$v || (is_numeric($v) && $row[$k]!==null && (string)$row[$k]===(string)$v)), "$u $k");
        }
    }

    private function batch(int $seq,string $t,array $batch,bool $undo): void
    {
        $before=$this->rows($t,$batch);
        if ($undo) {
            $backup=$this->db->query("SELECT * FROM g23_restore WHERE seq=$seq FOR UPDATE")->fetch(PDO::FETCH_ASSOC);
            self::check($backup && $backup['after_hash']===hash('sha256',serialize($before)),'changed since G23 '.$seq);
            $saved=json_decode(gzuncompress($backup['before_rows']),true,32,JSON_THROW_ON_ERROR);
            $batch=array_reverse($batch,true);
        }
        $targets=[];
        foreach ($batch as $u=>[$a,$b]) {
            if ($undo) [$a,$b]=[$b,$a];
            $this->matches($before[$u]??null,$a,$u);
            $params=[];
            if ($b===null && $t!=='contents') {
                self::check($undo,'unexpected removal');
                $b=['deleted_at'=>gmdate('Y-m-d H:i:s')];
                if ($t==='concepts') $b+=['active'=>0,'status'=>'archived'];
            }
            if ($b===null) {
                $sql='DELETE FROM contents WHERE public_id=?';
                $params=[$u];
            } elseif ($a===null) {
                $b['public_id']=$u;
                if ($undo) $b=$saved[$u];
                $sql="INSERT INTO $t (".implode(',',array_keys($b)).') VALUES ('.implode(',',array_fill(0,count($b),'?')).')';
                $params=array_values($b);
            } else {
                $sql="UPDATE $t SET ".implode(',',array_map(fn($k)=>"$k=?",array_keys($b)));
                if ($t!=='contents') $sql.=',version=version+1';
                $sql.=' WHERE public_id=?';
                $params=[...array_values($b),$u];
            }
            $stmt=$this->queries[$sql]??=$this->db->prepare($sql);
            $stmt->execute($params);
            $targets[$u]=$b;
        }
        $after=$this->rows($t,$batch);
        foreach ($targets as $u=>$b) $this->matches($after[$u]??null,$b,$u);
        if (!$undo) {
            $this->db->prepare('INSERT INTO g23_restore VALUES(?,?,?)')->execute([$seq,
                gzcompress(json_encode($before,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),1),hash('sha256',serialize($after))]);
        }
    }

    private function integrity(): void
    {
        foreach (['translations'=>['es','fa'],'concept_relations'=>['source_concept','target_concept']] as $t=>[$l,$r]) {
            $extra=$t==='translations'?" OR a.language_code<>'es' OR b.language_code<>'fa'":' OR a.id=b.id';
            $bad=$this->db->query("SELECT x.public_id FROM $t x
                LEFT JOIN concepts a ON a.id=x.{$l}_id AND a.public_id=x.{$l}_public_id
                LEFT JOIN concepts b ON b.id=x.{$r}_id AND b.public_id=x.{$r}_public_id
                WHERE x.owner_user_id IS NULL AND x.deleted_at IS NULL AND
                (a.id IS NULL OR b.id IS NULL OR a.owner_user_id IS NOT NULL OR b.owner_user_id IS NOT NULL
                OR a.deleted_at IS NOT NULL OR b.deleted_at IS NOT NULL OR a.active=0 OR b.active=0 $extra) LIMIT 1")->fetchColumn();
            self::check(!$bad,"$t $bad");
        }
    }
}
