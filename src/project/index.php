<?php
require_once __DIR__ . '/../common/headSecure.php';
if (!$AUTH->instancePermissionCheck("PROJECTS:VIEW") or !isset($_GET['id'])) die($TWIG->render('404.twig', $PAGEDATA));
$PAGEDATA['USE_TWIG_404'] = true;
require_once __DIR__ . '/../api/projects/data.php'; //Where most of the data comes from

//AuditLog
$DBLIB->where("auditLog.auditLog_deleted", 0);
$DBLIB->where("auditLog.projects_id", $PAGEDATA['project']['projects_id']);
$DBLIB->where("auditLog.auditLog_actionType", "LIVE-ATTENDANCE", "!=");
$DBLIB->where("auditLog.auditLog_actionTable", "projects"); //TODO show more in the log but for now only project stuff
$DBLIB->join("users", "auditLog.users_userid=users.users_userid", "LEFT");
$DBLIB->orderBy("auditLog.auditLog_timestamp", "DESC");
$DBLIB->orderBy("auditLog.auditLog_id", "DESC");
$PAGEDATA['project']['auditLog'] = $DBLIB->get("auditLog",null, ["auditLog.*", "users.users_name1", "users.users_name2", "users.users_email"]);

$PAGEDATA['pageConfig'] = ["TITLE" => $PAGEDATA["project"]['projects_name'], "BREADCRUMB" => false];

// Planning files use the existing project attachment type and S3 store.
if (empty($_SESSION['planningFilesCsrf'])) $_SESSION['planningFilesCsrf'] = bin2hex(random_bytes(32));
$PAGEDATA['planningCsrf'] = $_SESSION['planningFilesCsrf'];
$PAGEDATA['stagePlanningFiles'] = [];
$PAGEDATA['shiftPlanningFiles'] = [];
if ($CONFIG['FILES_ENABLED'] === 'Enabled' && $AUTH->data['instance']['instances_storageEnabled'] && $PAGEDATA['project']['projectsTypes_config_files']) {
    foreach (['stage', 'shift'] as $category) {
        $DBLIB->where('instances_id', $AUTH->data['instance']['instances_id']);
        $DBLIB->where('s3files_planningCategory', $category);
        $PAGEDATA[$category . 'PlanningFiles'] = $bCMS->s3List(7, $PAGEDATA['project']['projects_id']);
    }
}

//Edit Options - Client List
if ($AUTH->instancePermissionCheck("PROJECTS:EDIT:CLIENT")) {
    $DBLIB->where("instances_id", $AUTH->data['instance']['instances_id']);
    $PAGEDATA['clients'] = $DBLIB->get("clients", null, ["clients_id", "clients_name", "clients_archived"]);
}

//Edit Options - Locations list
if ($AUTH->instancePermissionCheck("PROJECTS:EDIT:ADDRESS")) {
    $thisProjectLocationFound = false;
    $PAGEDATA['locations'] = [];
    $DBLIB->where("locations.instances_id", $AUTH->data['instance']['instances_id']);
    $DBLIB->where("locations.locations_deleted", 0);
    $DBLIB->where("locations.locations_archived", 0);
    $DBLIB->where("(locations_subOf IS NULL)");
    $DBLIB->orderBy("locations.locations_name", "ASC");
    $locations = $DBLIB->get('locations',null,["locations.*"]);
    function linkedLocations($locationId, $tier, $locationKey)
    {
        global $DBLIB, $PAGEDATA, $AUTH, $bCMS, $thisProjectLocationFound;
        $DBLIB->where("locations_subOf", $locationId);
        $DBLIB->where("locations.instances_id", $AUTH->data['instance']['instances_id']);
        $DBLIB->orderBy("locations.locations_name", "ASC");
        $DBLIB->where("locations.locations_archived", 0);
        $DBLIB->where("locations.locations_deleted", 0);
        $locations = $DBLIB->get("locations", null, ["locations.*"]);
        $tier += 1;
        foreach ($locations as $location) {
            $location['tier'] = $tier;
            if ($location['locations_id'] == $PAGEDATA['project']['locations_id']) $thisProjectLocationFound = true;
            $PAGEDATA['locations'][$locationKey]['linkedToThis'][] = $location;
            linkedLocations($location['locations_id'], $tier, $locationKey);
        }
    }
    foreach ($locations as $index => $location) {
        if ($location['locations_id'] == $PAGEDATA['project']['locations_id']) $thisProjectLocationFound = true;
        $PAGEDATA['locations'][] = $location;
        $PAGEDATA['locations'][$index]['linkedToThis'] = [];
        linkedLocations($location['locations_id'], 0, $index);
    }

    if (!$thisProjectLocationFound) {
        // The current location is presumably archived as we can't find it
        $DBLIB->where("locations.instances_id", $AUTH->data['instance']['instances_id']);
        $DBLIB->where("locations.locations_id", $PAGEDATA['project']['locations_id']);
        $DBLIB->where("locations.locations_deleted", 0);
        $thisProjectLocation = $DBLIB->getOne('locations');
        if ($thisProjectLocation) $PAGEDATA['locations'][] = $thisProjectLocation;
    }
}

//Crew Recruitment
if ($AUTH->instancePermissionCheck("PROJECTS:PROJECT_CREW:VIEW:VIEW_AND_APPLY_FOR_CREW_ROLES")) {
    $DBLIB->where("projectsVacantRoles.projectsVacantRoles_deleted",0);
    $DBLIB->where("projectsVacantRoles.projectsVacantRoles_open",1);
    $DBLIB->where("(projectsVacantRoles.projectsVacantRoles_deadline IS NULL OR projectsVacantRoles.projectsVacantRoles_deadline >= '" . date("Y-m-d H:i:s") . "')");
    $DBLIB->where("(projectsVacantRoles.projectsVacantRoles_slots > projectsVacantRoles.projectsVacantRoles_slotsFilled)");
    $DBLIB->where("projectsVacantRoles.projects_id", $PAGEDATA['project']['projects_id']);
    if ($AUTH->data['instance']["instancePositions_id"]) $DBLIB->where("(projectsVacantRoles.projectsVacantRoles_visibleToGroups IS NULL OR (FIND_IN_SET(" . $AUTH->data['instance']["instancePositions_id"] . ", projectsVacantRoles.projectsVacantRoles_visibleToGroups) > 0))"); //If the user doesn't have a position - they're server admins
    $PAGEDATA['crewRecruitment'] = $DBLIB->get("projectsVacantRoles");
}

/**
 * Variables for the board view (asset dispatch)
 */
$PAGEDATA['BOARDASSETS'] = [];
$PAGEDATA['BOARDSTATUSES'] = []; //A slimmer version of the above for loading into Javascript!
$PAGEDATA['BOARDASSETS'][$AUTH->data['instance']['instances_id']] = buildAssetsAssignmentsBoard($AUTH->data['instance']['instances_id'], $PAGEDATA['FINANCIALS']['assetsAssigned']);
$PAGEDATA['BOARDSTATUSES'][$AUTH->data['instance']['instances_id']] = stripBoardAssets($PAGEDATA['BOARDASSETS'][$AUTH->data['instance']['instances_id']]); //For the JS Array
foreach ($PAGEDATA['FINANCIALS']['assetsAssignedSUB'] as $instance) { //Go through the sub projects
    $PAGEDATA['BOARDASSETS'][$instance['instance']['instances_id']] = buildAssetsAssignmentsBoard($instance['instance']['instances_id'], $instance['assets']);
    $PAGEDATA['BOARDSTATUSES'][$instance['instance']['instances_id']] = stripBoardAssets($PAGEDATA['BOARDASSETS'][$instance['instance']['instances_id']]); //for the JS Array
}

//Edit Options - Project Statuses list
if ($AUTH->instancePermissionCheck("PROJECTS:EDIT:STATUS")) {
    $DBLIB->where("instances_id", $AUTH->data['instance']['instances_id']);
    $DBLIB->where("projectsStatuses_deleted", 0);
    $DBLIB->orderBy("projectsStatuses_rank", "ASC");
    $PAGEDATA['POSSIBLEPROJECTSTATUSES'] = $DBLIB->get("projectsStatuses", null, ["projectsStatuses_id", "projectsStatuses_name", "projectsStatuses_description", "projectsStatuses_assetsReleased"]);
}

//Edit options - Potential project types for changing project type
$DBLIB->where("projectsTypes_deleted", 0);
$DBLIB->where("instances_id", $AUTH->data['instance']['instances_id']);
$DBLIB->orderBy("projectsTypes_name", "ASC");
$PAGEDATA['potentialProjectTypes'] = $DBLIB->get("projectsTypes");

//Edit options - Potential project managers for changing manager
$DBLIB->orderBy("users.users_name1", "ASC");
$DBLIB->orderBy("users.users_name2", "ASC");
$DBLIB->orderBy("users.users_created", "ASC");
$DBLIB->where("users_deleted", 0);
$DBLIB->join("userInstances", "users.users_userid=userInstances.users_userid", "LEFT");
$DBLIB->join("instancePositions", "userInstances.instancePositions_id=instancePositions.instancePositions_id", "LEFT");
$DBLIB->where("instances_id",  $AUTH->data['instance']['instances_id']);
$DBLIB->where("userInstances.userInstances_deleted",  0);
$DBLIB->where("(userInstances.userInstances_archived IS NULL OR userInstances.userInstances_archived >= '" . date('Y-m-d H:i:s') . "')");
$PAGEDATA['potentialProjectManagers'] = $DBLIB->get('users', null, ["users.users_name1", "users.users_name2", "users.users_userid"]);


$PAGEDATA['customMaterialVersion'] = substr(hash_file('sha256', __DIR__ . '/custom-material.js'), 0, 16);

// The live workspace uses the same session, project and permission model as every project tab.
$_SESSION['projectOperationsCsrf'] ??= bin2hex(random_bytes(32));
// Keep cached scripts/styles compatible with the HTML across deployments, including CDN caches.
$operationsFiles = ['operations.css', 'cues.css', 'operations-sync.js', 'attendance.js', 'material-operations.js',
    'live-operations.js', 'cuePlanning.js', 'cueLive.js', 'project_index.twig', 'twigIncludes/operations.twig',
    'twigIncludes/cuePlanning.twig', 'twigIncludes/cueLive.twig'];
$PAGEDATA['operationsAssetVersion'] = substr(hash('sha256', implode('', array_map(
    fn($file) => hash_file('sha256', __DIR__ . '/' . $file), $operationsFiles
))), 0, 16);

$PAGEDATA['operationsConfig'] = [
    'project' => (int)$PAGEDATA['project']['projects_id'], 'instance' => (int)$AUTH->data['instance']['instances_id'], 'user' => (int)$AUTH->data['users_userid'],
    'csrf' => $_SESSION['projectOperationsCsrf'], 'crewView' => $AUTH->instancePermissionCheck('PROJECTS:PROJECT_CREW:VIEW'),
    'managerName' => trim(($PAGEDATA['project']['users_name1'] ?? '') . ' ' . ($PAGEDATA['project']['users_name2'] ?? '')),
    'shiftEdit' => $AUTH->instancePermissionCheck('PROJECTS:PROJECT_CREW:CREATE') && $AUTH->instancePermissionCheck('PROJECTS:PROJECT_CREW:EDIT'),
    'timeZone' => $CONFIG['TIMEZONE'] ?: 'Europe/Berlin', 'session' => $CONFIG['ROOTURL'] . '/api/login/session.php',
    'endpoints' => [
        'cues' => $CONFIG['ROOTURL'] . '/api/projects/cues.php',
        'attendance' => $CONFIG['ROOTURL'] . '/api/projects/attendance.php', 'material' => $CONFIG['ROOTURL'] . '/api/projects/assets/operations.php',
        'tasks' => $CONFIG['ROOTURL'] . '/api/taskPlanning/action.php', 'note' => $CONFIG['ROOTURL'] . '/api/projects/newQuickComment.php',
        'comments' => $CONFIG['ROOTURL'] . '/api/projects/getComments.php?recent=1',
    ],
];

//Edit Options - can create sub projects?
$PAGEDATA['canCreateSubProjects'] = $bCMS->instanceHasProjectCapacity($AUTH->data['instance']['instances_id']);

if (isset($_GET['list']) and $PAGEDATA['project']['projectsTypes_config_assets'] == 1 and (count($PAGEDATA['FINANCIALS']['assetsAssigned'])>0 or count($PAGEDATA['FINANCIALS']['assetsAssignedSUB'])>0 or count($PAGEDATA['FINANCIALS']['customMaterials'])>0)) echo $TWIG->render('project/project_assetsPage.twig', $PAGEDATA);
else echo $TWIG->render('project/project_index.twig', $PAGEDATA);
?>
