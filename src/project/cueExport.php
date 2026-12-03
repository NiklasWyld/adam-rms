<?php
require_once __DIR__ . '/../common/headSecure.php';
require_once __DIR__ . '/../common/libs/CuePlanning.php';
if (!$AUTH->instancePermissionCheck('PROJECTS:VIEW')) die($TWIG->render('404.twig',$PAGEDATA));
try {
    $service = new CuePlanning($DBLIB,(int)$AUTH->data['instance']['instances_id'],(int)$AUTH->data['users_userid']);
    $project = TaskPlanning::id($_GET['id'] ?? null);
    $PAGEDATA['project'] = $service->project($project);
    if (isset($_GET['run'])) {
        $document = $service->document($project,TaskPlanning::id($_GET['run']),false,false);
        $PAGEDATA['cuePlan'] = $document['run']['plan'];
        $PAGEDATA['cueRunName'] = $document['run']['name'];
    } else $PAGEDATA['cuePlan'] = $service->plan($project);
} catch (InvalidArgumentException | OutOfBoundsException $e) { http_response_code(404); die($TWIG->render('404.twig',$PAGEDATA)); }
$PAGEDATA['INSTANCELOGO'] = PdfFormat::businessLogo($DBLIB,$bCMS,$AUTH->data['instance']);
header('Cache-Control: no-store');
echo $TWIG->render('project/cueExport.twig',$PAGEDATA);
