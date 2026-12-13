<?php
require_once __DIR__ . '/../../apiHeadSecure.php';
require_once __DIR__ . '/../../../common/libs/ProjectCustomMaterial.php';
header_remove('Access-Control-Allow-Origin');
header('Cache-Control: no-store');
if (!$AUTH->instancePermissionCheck('PROJECTS:VIEW')) finish(false, ['code' => 'AUTH-ERROR', 'message' => 'Keine Projektberechtigung.']);
$_SESSION['projectOperationsCsrf'] ??= bin2hex(random_bytes(32));
try {
    $project = TaskPlanning::id($_POST['projects_id'] ?? null);
    $record = (new TaskPlanning($DBLIB, (int)$AUTH->data['instance']['instances_id'], (int)$AUTH->data['users_userid']))->project($project);
    $permissions = ['edit' => $AUTH->instancePermissionCheck('PROJECTS:PROJECT_ASSETS:CREATE:ASSIGN_AND_UNASSIGN'),
        'price' => $AUTH->instancePermissionCheck('PROJECTS:PROJECT_ASSETS:EDIT:CUSTOM_PRICE'),
        'discount' => $AUTH->instancePermissionCheck('PROJECTS:PROJECT_ASSETS:EDIT:DISCOUNT'),
        'check' => $AUTH->instancePermissionCheck('PROJECTS:PROJECT_ASSETS:EDIT:ASSIGNMENT_STATUS')];
    $service = new ProjectCustomMaterial($DBLIB, (int)$AUTH->data['instance']['instances_id'], (int)$AUTH->data['users_userid']);
    $action = $_POST['action'] ?? 'data'; $result = [];
    if ($action !== 'data') {
        if (!is_string($action)) throw new InvalidArgumentException('Ungültige Aktion.');
        if (!($action === 'check' ? $permissions['check'] : $permissions['edit'])) finish(false, ['code' => 'AUTH-ERROR', 'message' => 'Keine Berechtigung für Materialänderungen.']);
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') finish(false, ['code' => 'METHOD-ERROR', 'message' => 'POST erforderlich.']);
        if (!is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['projectOperationsCsrf'], $_POST['csrf'])) finish(false, ['code' => 'CSRF-ERROR', 'message' => 'Sitzung geändert. Bitte neu laden.']);
        $result = $service->mutate($project, $action, TaskPlanning::json($_POST['payload'] ?? null), TaskPlanning::text($_POST['request_id'] ?? '', 64, true), $permissions,
            function ($changes) use ($bCMS, $AUTH, $project, $action) { $bCMS->auditLog('CUSTOM-MATERIAL-' . strtoupper($action), 'projects', json_encode($changes, JSON_THROW_ON_ERROR), $AUTH->data['users_userid'], null, $project); });
    }
    if ($record['projects_archived']) $permissions = array_fill_keys(array_keys($permissions), false);
    $data = $service->document($project);
    $currency = new Money\Currency($AUTH->data['instance']['instances_config_currency']);
    foreach ($data['items'] as &$item) $item['totalAmount'] = ProjectCustomMaterial::amounts($item, $currency)['discountPrice']->getAmount();
    unset($item);
    finish(true, null, ['currency' => $currency->getCode(), 'csrf' => $_SESSION['projectOperationsCsrf'], 'data' => $data, 'permissions' => $permissions, 'operation' => $result]);
} catch (InvalidArgumentException $e) { finish(false, ['code' => 'PARAM-ERROR', 'message' => $e->getMessage()]);
} catch (OutOfBoundsException $e) { finish(false, ['code' => 'NOT-FOUND', 'message' => $e->getMessage()]);
} catch (DomainException $e) { finish(false, ['code' => 'CONFLICT', 'message' => $e->getMessage()]);
} catch (Throwable $e) { error_log('Custom material: ' . $e->getMessage()); finish(false, ['code' => 'SAVE-ERROR', 'message' => 'Materialposition konnte nicht gespeichert werden.']); }
