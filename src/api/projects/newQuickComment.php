<?php
require_once __DIR__ . '/../apiHeadSecure.php';

if (!$AUTH->instancePermissionCheck("PROJECTS:VIEW") or !isset($_POST['projects_id'])) die("404");

$DBLIB->where("projects.instances_id", $AUTH->data['instance']['instances_id']);
$DBLIB->where("projects.projects_deleted", 0);
$DBLIB->where("projects.projects_id", $_POST['projects_id']);
$project = $DBLIB->getone("projects", ["projects.projects_id"]);
if (!$project) { if (isset($_POST['request_id'])) finish(false, ['code' => 'NOT-FOUND', 'message' => 'Projekt nicht gefunden.']); die("404"); }

// The live quick-note path reuses comments, with a durable receipt for offline retries.
if (isset($_POST['request_id'])) {
    require_once __DIR__ . '/../../common/libs/ProjectOperations.php';
    $_SESSION['projectOperationsCsrf'] ??= bin2hex(random_bytes(32));
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['projectOperationsCsrf'], $_POST['csrf'])) finish(false, ['code' => 'CSRF-ERROR', 'message' => 'Sitzung geändert.']);
    try {
        $text = TaskPlanning::text($_POST['text'] ?? '', 4000, true);
        $ops = new ProjectOperations($DBLIB, (int)$AUTH->data['instance']['instances_id'], (int)$AUTH->data['users_userid']);
        $result = $ops->run((int)$project['projects_id'], 'note', ['text' => $text], TaskPlanning::text($_POST['request_id'], 64, true), function () use ($bCMS, $AUTH, $project, $text) {
            $bCMS->auditLog('QUICKCOMMENT', 'projects', htmlspecialchars($text, ENT_QUOTES, 'UTF-8'), $AUTH->data['users_userid'], null, $project['projects_id']);
            return ['saved' => true];
        });
        finish(true, null, $result);
    } catch (DomainException $e) { finish(false, ['code' => 'CONFLICT', 'message' => $e->getMessage()]);
    } catch (InvalidArgumentException $e) { finish(false, ['code' => 'PARAM-ERROR', 'message' => $e->getMessage()]);
    } catch (Throwable $e) { error_log('Live note: ' . $e->getMessage()); finish(false, ['code' => 'SAVE-ERROR', 'message' => 'Notiz konnte nicht gespeichert werden.']); }
}

$bCMS->auditLog("QUICKCOMMENT", "projects", $bCMS->cleanString($_POST['text']), $AUTH->data['users_userid'],null, $_POST['projects_id']);

finish(true, null, ["projects_id" => $project]);

/** @OA\Post(
 *     path="/projects/newQuickComment.php", 
 *     summary="New Quick Comment", 
 *     description="Create a new project quick comment  
Requires Instance Permission PROJECTS:VIEW
", 
 *     operationId="newQuickComment", 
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
 *     @OA\Parameter(
 *         name="text",
 *         in="query",
 *         description="Comment Text",
 *         required="true", 
 *         @OA\Schema(
 *             type="string"), 
 *         ), 
 * )
 */