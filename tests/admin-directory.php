<?php
declare(strict_types=1);

require_once dirname(__DIR__).'/bootstrap/app.php';

use Yadin\Http\ApiException;
use Yadin\Services\{UserService, TokenService, SubscriptionEvaluator, SubscriptionAdminService};
use Yadin\Security\AuditLogger;

function check(bool $ok, string $message): void
{
    if (!$ok) throw new RuntimeException($message);
}
function failsWith(int $status, callable $work): void
{
    try { $work(); }
    catch (ApiException $error) {
        check($error->statusCode === $status, $error->getMessage());
        return;
    }
    throw new RuntimeException("Expected $status");
}

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
$db->exec("CREATE TABLE users(id INTEGER PRIMARY KEY,public_id TEXT,username TEXT UNIQUE,email TEXT UNIQUE,
 display_name TEXT,role TEXT,status TEXT,created_at TEXT,updated_at TEXT,last_login_at TEXT,time_zone TEXT,
 subscription_version INTEGER DEFAULT 1, subscription_plan TEXT DEFAULT 'free', subscription_note TEXT,
 subscription_started_at TEXT,subscription_expires_at TEXT,subscription_paused_at TEXT,subscription_paused_remaining_seconds INTEGER);
 CREATE TABLE subscription_policies(id INTEGER);
 CREATE TABLE subscription_admin_requests(target_user_id,request_id,request_hash,response_json,created_at);
 CREATE TABLE audit_logs(actor_user_id,device_id,event_type,target_type,target_id,ip_address,details_json,created_at);
 CREATE TABLE devices(id INTEGER,user_id INTEGER,device_name,platform,last_seen_at,last_sync_at,revoked_at);
 CREATE TABLE access_tokens(user_id INTEGER,device_id INTEGER,revoked_at);
 CREATE TABLE refresh_tokens(user_id INTEGER,device_id INTEGER,revoked_at);
 CREATE TABLE concepts(id INTEGER,active INTEGER,deleted_at,owner_user_id,status);
 INSERT INTO concepts VALUES(1,1,NULL,NULL,'published'),(2,0,NULL,NULL,'archived');
 CREATE TABLE user_learning_states(user_id INTEGER,direction,concept_id,last_reviewed_day,stage,sm2_repetitions,fsrs_reps,deleted_at);
 INSERT INTO user_learning_states VALUES(2,'NORMAL',1,NULL,'LEARNED',0,0,NULL),(2,'NORMAL',2,NULL,'LEARNED',0,0,NULL);
 CREATE TABLE user_achievements(user_id INTEGER,unlocked_at);
 CREATE TABLE user_review_history(user_id INTEGER,reviewed_day,reviewed_at);
 INSERT INTO devices VALUES(1,2,'mobile','android',NULL,NULL,NULL);
 INSERT INTO access_tokens VALUES(2,1,NULL);
 INSERT INTO refresh_tokens VALUES(2,1,NULL);");
$audit = new AuditLogger($db);
$eval = new SubscriptionEvaluator($db);
$users = new UserService($db,new TokenService($db,$audit),$audit,$eval);
check(!$users->profilesReady(),'legacy fallback');
$db->exec("ALTER TABLE users ADD COLUMN admin_profile_version INTEGER DEFAULT 1;
 CREATE TABLE admin_user_profiles(user_id INTEGER PRIMARY KEY,first_name,last_name,phone_e164,birth_date,country_code,private_note,created_at,updated_at)");
$insert = $db->prepare("INSERT INTO users (public_id,username,display_name,role,status,created_at,updated_at)
 VALUES(?,?,?,?,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
for ($i=1;$i<=205;$i++) {
    $insert->execute([sprintf('00000000-0000-4000-8000-%012d',$i),"test$i","User $i",$i===1?'admin':'member']);
}
$edit = fn($id,$fields) => $users->adminTransaction(1,fn()=>$users->editAccount(1,(string)$id,$fields,'127.0.0.1'));
check(count($users->directory(['page'=>5],50)['items'])===5,'page 5');
$u=$edit(205,['expectedProfileVersion'=>1,'profile'=>['firstName'=>'مانی','phone'=>'+34 123-456','privateNote'=>'PRIVATE_TEST']]);
check($u['profile']['phone']==='+34123456' && $u['profileVersion']===2,'edit');
$list=$users->directory(['q'=>'مانی'],50);
check($list['summary']['total']===205 && $list['filteredTotal']===1,'global totals');
check(!str_contains(json_encode($list),'PRIVATE_TEST'),'directory privacy');
failsWith(409,fn()=>$edit(205,['expectedProfileVersion'=>1,'username'=>'second']));
failsWith(422,fn()=>$edit(205,['expectedProfileVersion'=>2,'profile'=>['birthDate'=>'2020-02-31']]));
failsWith(422,fn()=>$edit(205,['expectedProfileVersion'=>2,'profile'=>['countryCode'=>'XX']]));
failsWith(409,fn()=>$edit(205,['expectedProfileVersion'=>2,'username'=>'test2']));
check($users->profileDetails('205')['profileVersion']===2,'rollback');
failsWith(409,fn()=>$edit(1,['role'=>'member']));
failsWith(404,fn()=>$users->removeDevice(1,'3',1,'127.0.0.1'));
$edit(2,['status'=>'disabled']);
check((bool)$db->query('SELECT revoked_at FROM access_tokens')->fetchColumn(),'session invalidated');
check($users->learningSummary('2','NORMAL')['learningStage']===1,'zero achievements');
check($users->learningSummary('2','NORMAL')['learnedCount']===1,'exclude archived');
check($users->learningSummary('2','REVERSE')['practicedCount']===0,'direction isolation');
$db->exec("UPDATE users SET subscription_plan='1m',subscription_expires_at='2030-01-01 00:00:00' WHERE id=3");
$sub=new SubscriptionAdminService($db,$eval,$users);
$correct=fn($start,$key,$version)=>$sub->mutateUserSubscription(1,'3',[
 'action'=>'set_started_at','startedAt'=>$start,'reason'=>'test','expectedVersion'=>$version,'idempotencyKey'=>$key
],'127.0.0.1',strtotime('2026-12-01 UTC'));
$correct('2026-11-01T00:00:00Z','once',1);
$correct('2026-11-01T00:00:00Z','once',1);
failsWith(422,fn()=>$correct('2026-12-02T00:00:00Z','future',2));
check($users->profileDetails('3')['subscriptionVersion']===2,'idempotency');
check($db->query('SELECT subscription_expires_at FROM users WHERE id=3')->fetchColumn()==='2030-01-01 00:00:00','expiry unchanged');
echo "Admin directory checks passed\n";
