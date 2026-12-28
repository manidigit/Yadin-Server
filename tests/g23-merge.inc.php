<?php
// Disposable database from the MariaDB migration suite only.
use Yadin\Services\G23Merge;
$rc=new ReflectionClass(G23Merge::class);
$merge=function(array $changes,bool $undo=false) use($db,$rc) {
    $job=$rc->newInstanceWithoutConstructor();
    $rc->getConstructor()->invoke($job,$db);
    return $rc->getMethod('execute')->invoke($job,implode("\n",array_map('json_encode',$changes)),10,$undo);
};
$db->exec("INSERT INTO vocabulary_revisions(revision_number,seed_version) VALUES(148,'test148')");
$u='afefab51-a614-4b79-9a9b-0c1a411fb899';
$db->exec("INSERT INTO concepts(public_id,language_code,full_text,status) VALUES('$u','es','prueba','published')");
$fa='66753fa3-1791-4f70-a730-b861c214dd34';
$changes=[
    ['concepts',$u,['full_text'=>'prueba'],['full_text'=>'la prueba']],
    ['concepts',$fa,null,['full_text'=>'آزمون','language_code'=>'fa','status'=>'published','active'=>1,'primary_category_uuid'=>null]],
    ['translations','9820971e-1e4a-4631-9862-09f56ea4b7f5',null,['es_public_id'=>$u,'fa_public_id'=>$fa,'es_order'=>0,'fa_order'=>0]],
];
$bad=$changes;
$bad[2][3]['es_public_id']='missing';
try { $merge($bad); throw new RuntimeException('accepted missing dependency'); }
catch (\Yadin\Http\ApiException $e) { assertStage2bSame('prueba',$db->query("SELECT full_text FROM concepts WHERE public_id='$u'")->fetchColumn(),'abort atomic'); }
assertStage2bSame(149,$merge($changes)['revision'],'apply');
assertStage2bSame(150,$merge($changes,true)['revision'],'undo');
assertStage2bSame('prueba',$db->query("SELECT full_text FROM concepts WHERE public_id='$u'")->fetchColumn(),'restore');
assertStage2bSame(0,(int)$db->query("SELECT active FROM concepts WHERE public_id='$fa'")->fetchColumn(),'archive new');
