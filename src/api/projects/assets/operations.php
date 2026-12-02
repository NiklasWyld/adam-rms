<?php
require_once __DIR__ . '/../../apiHeadSecure.php';
require_once __DIR__ . '/../../../common/libs/ProjectMaterial.php';
header_remove('Access-Control-Allow-Origin');
if (!$AUTH->instancePermissionCheck('PROJECTS:VIEW')) finish(false, ['code' => 'AUTH-ERROR', 'message' => 'Keine Projektberechtigung.']);
$_SESSION['projectOperationsCsrf'] ??= bin2hex(random_bytes(32));
try {
    $project = TaskPlanning::id($_POST['projects_id'] ?? null);
    $editable = $AUTH->instancePermissionCheck('PROJECTS:PROJECT_ASSETS:EDIT:ASSIGNMENT_STATUS');
    $service = new ProjectMaterial($DBLIB, (int)$AUTH->data['instance']['instances_id'], (int)$AUTH->data['users_userid']);
    $action = $_POST['action'] ?? 'data'; $result = [];
    if ($action !== 'data') {
        if (!$editable) finish(false, ['code' => 'AUTH-ERROR', 'message' => 'Keine Berechtigung für Materialbewegungen.']);
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') finish(false, ['code' => 'METHOD-ERROR', 'message' => 'POST erforderlich.']);
        if (!is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['projectOperationsCsrf'], $_POST['csrf'])) finish(false, ['code' => 'CSRF-ERROR', 'message' => 'Sitzung geändert. Bitte erneut versuchen.']);
        $result = $service->mutate($project, is_string($action) ? $action : '', TaskPlanning::json($_POST['payload'] ?? null), TaskPlanning::text($_POST['request_id'] ?? '', 64, true), function ($changes) use ($bCMS, $AUTH, $project, $action) {
            $bCMS->auditLog('LIVE-MATERIAL-' . strtoupper($action), 'projects', json_encode($changes, JSON_THROW_ON_ERROR), $AUTH->data['users_userid'], null, $project);
        });
    }
    finish(true, null, ['csrf' => $_SESSION['projectOperationsCsrf'], 'data' => $service->document($project, $editable), 'operation' => $result]);
} catch (InvalidArgumentException $e) { finish(false, ['code' => 'PARAM-ERROR', 'message' => $e->getMessage()]);
} catch (OutOfBoundsException $e) { finish(false, ['code' => 'NOT-FOUND', 'message' => $e->getMessage()]);
} catch (DomainException $e) { finish(false, ['code' => 'CONFLICT', 'message' => $e->getMessage()]);
} catch (Throwable $e) { error_log('Material operations: ' . $e->getMessage()); finish(false, ['code' => 'SAVE-ERROR', 'message' => 'Materialänderung konnte nicht gespeichert werden.']); }
