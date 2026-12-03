<?php
require_once __DIR__ . '/../apiHeadSecure.php';
require_once __DIR__ . '/../../common/libs/CuePlanning.php';
require_once __DIR__ . '/../../common/libs/ChannelPlanning.php';
header_remove('Access-Control-Allow-Origin');
if (!$AUTH->instancePermissionCheck('PROJECTS:VIEW')) finish(false,['code'=>'AUTH-ERROR','message'=>'Keine Projektberechtigung.']);
$_SESSION['projectOperationsCsrf'] ??= bin2hex(random_bytes(32));
try {
    $project = TaskPlanning::id($_POST['projects_id'] ?? null);
    $service = new CuePlanning($DBLIB,(int)$AUTH->data['instance']['instances_id'],(int)$AUTH->data['users_userid']);
    $action = $_POST['action'] ?? 'data';
    if (!is_string($action)) throw new InvalidArgumentException('Ungültige Aktion.');
    $input = TaskPlanning::json($_POST['payload'] ?? '{}');
    $edit = $AUTH->instancePermissionCheck('PROJECTS:CUES:EDIT'); $control = $AUTH->instancePermissionCheck('PROJECTS:CUES:CONTROL');
    $operation = [];
    if ($action === 'history') {
        finish(true,null,['events'=>$service->events($project,TaskPlanning::id($input['run'] ?? null))]);
    }
    if ($action !== 'data') {
        if (in_array($action,['save','template','deleteTemplate','import'],true) && !$edit) throw new UnexpectedValueException('Keine Berechtigung zur Cue-Planung.');
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') finish(false,['code'=>'METHOD-ERROR','message'=>'POST erforderlich.']);
        if (!is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['projectOperationsCsrf'],$_POST['csrf'])) finish(false,['code'=>'CSRF-ERROR','message'=>'Sitzung geändert. Bitte erneut versuchen.']);
        $operation = $service->mutate($project,$action,$input,TaskPlanning::text($_POST['request_id'] ?? '',64,true),$edit,$control);
    }
    $selected = $operation['run'] ?? (isset($input['run']) ? TaskPlanning::id($input['run']) : (isset($_POST['view_run']) ? TaskPlanning::id($_POST['view_run']) : null));
    $document = $service->document($project,$selected,$edit,$control);
    $document['syncToken'] = hash('sha256',json_encode($document,JSON_THROW_ON_ERROR));
    if ($action === 'data' && is_string($_POST['known'] ?? null) && hash_equals($document['syncToken'],$_POST['known']))
        finish(true,null,['csrf'=>$_SESSION['projectOperationsCsrf'],'unchanged'=>true]);
    finish(true,null,['csrf'=>$_SESSION['projectOperationsCsrf'],'data'=>$document,'operation'=>$operation]);
} catch (UnexpectedValueException $e) { finish(false,['code'=>'AUTH-ERROR','message'=>$e->getMessage()]);
} catch (InvalidArgumentException $e) { finish(false,['code'=>'PARAM-ERROR','message'=>$e->getMessage()]);
} catch (OutOfBoundsException $e) { finish(false,['code'=>'NOT-FOUND','message'=>$e->getMessage()]);
} catch (DomainException $e) { finish(false,['code'=>'CONFLICT','message'=>$e->getMessage()]);
} catch (Throwable $e) { error_log('Cues: '.$e->getMessage()); finish(false,['code'=>'SAVE-ERROR','message'=>'Cue-Daten konnten nicht gespeichert werden.']); }
