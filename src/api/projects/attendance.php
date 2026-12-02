<?php
require_once __DIR__ . '/../apiHeadSecure.php';
require_once __DIR__ . '/../../common/libs/ProjectAttendance.php';
header_remove('Access-Control-Allow-Origin');
if (!$AUTH->instancePermissionCheck('PROJECTS:VIEW') || !$AUTH->instancePermissionCheck('PROJECTS:PROJECT_CREW:VIEW')) finish(false, ['code' => 'AUTH-ERROR', 'message' => 'Keine Berechtigung für Anwesenheit.']);
$_SESSION['projectOperationsCsrf'] ??= bin2hex(random_bytes(32));
try {
    $project = TaskPlanning::id($_POST['projects_id'] ?? null);
    $service = new ProjectAttendance($DBLIB, (int)$AUTH->data['instance']['instances_id'], (int)$AUTH->data['users_userid']);
    $editable = $AUTH->instancePermissionCheck('PROJECTS:PROJECT_CREW:EDIT');
    $action = $_POST['action'] ?? 'data';
    $result = [];
    if ($action !== 'data') {
        if (!$editable) finish(false, ['code' => 'AUTH-ERROR', 'message' => 'Keine Berechtigung zum Erfassen der Anwesenheit.']);
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') finish(false, ['code' => 'METHOD-ERROR', 'message' => 'POST erforderlich.']);
        if (!is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['projectOperationsCsrf'], $_POST['csrf'])) finish(false, ['code' => 'CSRF-ERROR', 'message' => 'Sitzung geändert. Bitte erneut versuchen.']);
        if ($action !== 'save') throw new InvalidArgumentException('Unbekannte Aktion.');
        $input = TaskPlanning::json($_POST['payload'] ?? null);
        $key = TaskPlanning::text($_POST['request_id'] ?? '', 64, true);
        $result = $service->save($project, $input, $key, function ($shift, $changes) use ($bCMS, $AUTH, $project) {
            $bCMS->auditLog('LIVE-ATTENDANCE', 'projectAttendance', htmlspecialchars(json_encode($changes, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), ENT_QUOTES, 'UTF-8'), $AUTH->data['users_userid'], null, $project, $shift);
        });
    }
    finish(true, null, ['csrf' => $_SESSION['projectOperationsCsrf'], 'data' => $service->document($project, $editable), 'operation' => $result]);
} catch (InvalidArgumentException $e) { finish(false, ['code' => 'PARAM-ERROR', 'message' => $e->getMessage()]);
} catch (OutOfBoundsException $e) { finish(false, ['code' => 'NOT-FOUND', 'message' => $e->getMessage()]);
} catch (DomainException $e) { finish(false, ['code' => 'CONFLICT', 'message' => $e->getMessage()]);
} catch (Throwable $e) { error_log('Attendance: ' . $e->getMessage()); finish(false, ['code' => 'SAVE-ERROR', 'message' => 'Anwesenheit konnte nicht gespeichert werden.']); }
