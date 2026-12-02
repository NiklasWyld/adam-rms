<?php
/**
 * API
 * \projects\getComments.php
 * get comment data for given project
 *
 * Arguments:
 *  - projects_id: a project
 */

require_once __DIR__ . '/../apiHeadSecure.php';

if (!$AUTH->instancePermissionCheck("PROJECTS:VIEW") or !isset($_POST['projects_id'])) finish(false);

$DBLIB->where("projects.instances_id", $AUTH->data['instance']['instances_id']);
$DBLIB->where("projects.projects_deleted", 0);
$DBLIB->where("projects.projects_id", $_POST['projects_id']);
$project = $DBLIB->getone("projects",["projects_id"]);
if (!$project) finish(false);

$DBLIB->where("auditLog.auditLog_deleted", 0);
$DBLIB->where("auditLog.projects_id", $project['projects_id']);
$recent = ($_POST['recent'] ?? '') === '1';
$actions = ['QUICKCOMMENT', 'LIVE-MATERIAL-MOVE', 'LIVE-MATERIAL-UNDO', 'TASK-PLANNING-CREATE', 'TASK-PLANNING-UPDATE', 'SHIFT-PLANNING-SAVE', 'EDIT-STATUS'];
if ($AUTH->instancePermissionCheck('PROJECTS:PROJECT_CREW:VIEW')) $actions[] = 'LIVE-ATTENDANCE';
$DBLIB->where("auditLog.auditLog_actionType", $recent ? $actions : ['QUICKCOMMENT'], 'IN');
$DBLIB->join("users", "auditLog.users_userid=users.users_userid", "LEFT");
$DBLIB->orderBy("auditLog.auditLog_timestamp", "DESC");
$DBLIB->orderBy("auditLog.auditLog_id", "DESC");
$auditLog = $DBLIB->get("auditLog",$recent ? 50 : null, ["auditLog.*", "users.users_name1", "users.users_name2", "users.users_email"]);

// Only comments have public body text. Operational audit payloads retain private before/after details.
if ($recent) foreach ($auditLog as &$event) if ($event['auditLog_actionType'] !== 'QUICKCOMMENT') $event['auditLog_actionData'] = null;
if ($recent) {
    // Notes are independent of activity volume, so a busy event cannot push them out of view.
    $DBLIB->where('auditLog.auditLog_deleted', 0);
    $DBLIB->where('auditLog.projects_id', $project['projects_id']);
    $DBLIB->where('auditLog.auditLog_actionType', 'QUICKCOMMENT');
    $DBLIB->join('users', 'auditLog.users_userid=users.users_userid', 'LEFT');
    $DBLIB->orderBy('auditLog.auditLog_timestamp', 'DESC');
    $DBLIB->orderBy('auditLog.auditLog_id', 'DESC');
    $notes = $DBLIB->get('auditLog', 50, ['auditLog.*', 'users.users_name1', 'users.users_name2']);
    finish(true, null, ['history' => $auditLog, 'notes' => $notes]);
}
finish(true, null, $auditLog);

/** @OA\Post(
 *     path="/projects/getComments.php", 
 *     summary="Get Comments", 
 *     description="Get the comments of a project  
Requires Instance Permission PROJECTS:VIEW
", 
 *     operationId="getComments", 
 *     tags={"projects"}, 
 *     @OA\Response(
 *         response="200", 
 *         description="Success",
 *         @OA\MediaType(
 *             mediaType="application/json", 
 *             @OA\Schema( 
 *                 type="object", 
 *                 @OA\Property(
 *                     property="result", 
 *                     type="boolean", 
 *                     description="Whether the request was successful",
 *                 ),
 *             ),
 *         ),
 *     ), 
 *     @OA\Response(
 *         response="404", 
 *         description="Permission Error",
 *     ), 
 *     @OA\Parameter(
 *         name="projects_id",
 *         in="query",
 *         description="Project ID",
 *         required="true", 
 *         @OA\Schema(
 *             type="number"), 
 *         ), 
 * )
 */