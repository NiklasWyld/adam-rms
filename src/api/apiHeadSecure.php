<?php
require_once __DIR__ . '/apiHead.php';

requireApiLogin();
if (isset($_SERVER['HTTP_X_ADAMRMS_SESSION']) && !hash_equals($_SESSION['authNonce'] ?? '', $_SERVER['HTTP_X_ADAMRMS_SESSION'])) {
    http_response_code(401);
    finish(false, ['code' => 'AUTH', 'message' => 'Die Sitzung wurde erneuert. Die Anfrage wurde noch nicht ausgeführt.', 'notExecuted' => true]);
}
if (!isset($_POST['jwt']) && !WebSession::sameOrigin()) {
    http_response_code(403);
    finish(false, ['code' => 'CSRF-ERROR', 'message' => 'Die Anfrage stammt nicht von dieser AdamRMS-Seite.']);
}
if (isset($_SERVER['HTTP_X_ADAMRMS_USER']) && ((string)$AUTH->data['users_userid'] !== $_SERVER['HTTP_X_ADAMRMS_USER'] ||
    (string)($AUTH->data['instance']['instances_id'] ?? 0) !== ($_SERVER['HTTP_X_ADAMRMS_INSTANCE'] ?? '0'))) {
    http_response_code(409);
    finish(false, ['code' => 'AUTH-CONTEXT', 'message' => 'Konto oder Unternehmen wurde in einem anderen Tab gewechselt. Deine Eingaben sind noch hier; die Änderung wurde nicht gespeichert.']);
}
if (!$CONFIG['DEV']) {
    Sentry\configureScope(function (Sentry\State\Scope $scope): void {
        $scope->setUser(['username' => $GLOBALS['AUTH']->data['users_username'],"id"=> $GLOBALS['AUTH']->data['users_userid']]);
        if ($GLOBALS['AUTH']->data['instance']) $scope->setExtra('instances_id', $AUTH->data['instance']['instances_id']);
    });
} elseif (!$AUTH->serverPermissionCheck("USE-DEV") and !$GLOBALS['AUTH']->data['viewSiteAs']) finish(false,["message"=>"Can't use dev site"]);

$PAGEDATA['AUTH'] = $GLOBALS['AUTH'];
$PAGEDATA['USERDATA'] = $GLOBALS['AUTH']->data;
$PAGEDATA['USERDATA']['users_email_md5'] = md5($PAGEDATA['USERDATA']['users_email'] ?? '');

$analyticsPayload = $bCMS->sanitizeLoggedPayload($_POST);
$DBLIB->insert("analyticsEvents", [
    "analyticsEvents_timestamp" => date ("Y-m-d H:i:s"),
    "users_userid" => $AUTH->data['users_userid'],
    "adminUser_users_userid" => $AUTH->data['viewSiteAs'] ? $AUTH->data['viewSiteAs']['users_userid'] : null,
    "authTokens_id" => $AUTH->data['authTokens_id'],
    "instances_id" => $AUTH->data['instance'] ?  $AUTH->data['instance']['instances_id'] : null,
    "analyticsEvents_path" => strtok($_SERVER["REQUEST_URI"], '?'),
    "analyticsEvents_action" => "API-CALL",
    "analyticsEvents_payload" => ($analyticsPayload !== null && strlen($analyticsPayload) > 65535) ? null : $analyticsPayload,
]);