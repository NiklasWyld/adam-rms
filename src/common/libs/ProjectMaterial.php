<?php
declare(strict_types=1);
require_once __DIR__ . '/ProjectOperations.php';

/** Uses the existing assignment and status catalogue, including individually booked devices in groups. */
final class ProjectMaterial
{
    public function __construct(private $db, private int $instance, private int $user) {}
    public function document(int $project, bool $canEdit): array
    {
        $record = (new TaskPlanning($this->db, $this->instance, $this->user))->project($project);
        $items = $this->db->rawQuery('SELECT a.assetsAssignments_id AS id, a.assets_id AS asset, a.assetsAssignments_revision AS revision,
            COALESCE(a.assetsAssignmentsStatus_id,0) AS station, t.assetTypes_id AS type, t.assetTypes_name AS name, t.assetCategories_id AS category, c.assetCategories_name AS categoryName, t.assetTypes_definableFields AS fieldNames, d.asset_definableFields_1, d.asset_definableFields_2, d.asset_definableFields_3, d.asset_definableFields_4, d.asset_definableFields_5, d.asset_definableFields_6, d.asset_definableFields_7, d.asset_definableFields_8, d.asset_definableFields_9, d.asset_definableFields_10,
            d.assets_tag AS tag, d.assets_assetGroups AS assetGroups, d.instances_id AS instance, a.assetsAssignments_linkedTo AS linkedTo
            FROM assetsAssignments a JOIN projects p ON p.projects_id=a.projects_id JOIN assets d ON d.assets_id=a.assets_id AND d.assets_deleted=0
            JOIN assetTypes t ON t.assetTypes_id=d.assetTypes_id LEFT JOIN assetCategories c ON c.assetCategories_id=t.assetCategories_id WHERE p.projects_id=? AND p.instances_id=? AND p.projects_deleted=0 AND a.assetsAssignments_deleted=0
            ORDER BY t.assetTypes_name, d.assets_tag, a.assetsAssignments_id', [$project, $this->instance]);
        foreach ($items as &$item) foreach (['id', 'asset', 'revision', 'station', 'type', 'instance', 'category'] as $field) $item[$field] = (int)$item[$field];
        unset($item);
        foreach ($items as &$item) {
            $item['fields'] = []; $item['serialized'] = false;
            foreach (explode(',', $item['fieldNames'] ?? '') as $index => $name) {
                $value = $item['asset_definableFields_' . ($index + 1)] ?? null;
                if ($name !== '' && $value !== null && $value !== '') {
                    $item['fields'][$name] = $value;
                    if (preg_match('/serial|serien|imei/i', $name)) $item['serialized'] = true;
                }
            }
            unset($item['fieldNames']);
            for ($i = 1; $i <= 10; $i++) unset($item['asset_definableFields_' . $i]);
        }
        unset($item);
        global $bCMS, $CONFIG, $AUTH;
        if (($CONFIG['FILES_ENABLED'] ?? '') === 'Enabled' && ($AUTH->data['instance']['instances_storageEnabled'] ?? 0) == 1 && $items) {
            $this->db->where('s3files_meta_type', 2); $this->db->where('s3files_meta_subType', array_values(array_unique(array_column($items, 'type'))), 'IN');
            $this->db->where('s3files_meta_physicallyStored', 1); $this->db->where('s3files_meta_size', 1048576, '<=');
            $this->db->where('(s3files_meta_deleteOn IS NULL OR s3files_meta_deleteOn > NOW())');
            $images = [];
            foreach ($this->db->get('s3files', null, ['s3files_id', 's3files_meta_subType']) as $file) {
                $type = (int)$file['s3files_meta_subType'];
                if (!isset($images[$type])) $images[$type] = $bCMS->s3URL($file['s3files_id'], false, '+10 minutes', false, 'small');
            }
            foreach ($items as &$item) $item['image'] = $images[$item['type']] ?? null;
            unset($item);
        }
        $this->db->where('instances_id', $this->instance); $this->db->where('assetGroups_deleted', 0);
        $this->db->where('(users_userid IS NULL OR users_userid = ?)', [$this->user]);
        $groups = array_map(fn($r) => ['id' => (int)$r['assetGroups_id'], 'name' => $r['assetGroups_name']], $this->db->get('assetGroups', null, ['assetGroups_id', 'assetGroups_name']));
        $allowedGroups = array_column($groups, 'id');
        foreach ($items as &$item) {
            $item['groups'] = array_values(array_intersect($allowedGroups, array_map('intval', explode(',', $item['assetGroups'] ?? ''))));
            unset($item['assetGroups']);
        }
        unset($item);

        $owners = array_values(array_unique(array_merge([$this->instance], array_column($items, 'instance'))));
        $this->db->where('instances_id', $owners, 'IN'); $this->db->where('assetsAssignmentsStatus_deleted', 0); $this->db->orderBy('assetsAssignmentsStatus_order', 'ASC');
        $stations = array_map(fn($r) => ['id' => (int)$r['assetsAssignmentsStatus_id'], 'instance' => (int)$r['instances_id'], 'name' => $r['assetsAssignmentsStatus_name']], $this->db->get('assetsAssignmentsStatus'));
        $this->db->where('instances_id', $this->instance); $this->db->where('projects_id', $project); $this->db->where('users_userid', $this->user); $this->db->where('projectOperations_action', 'material-move');
        $this->db->where('JSON_LENGTH(projectOperations_result, ?) > 0', ['$.changes']);
        $this->db->orderBy('projectOperations_id', 'DESC');
        $last = $this->db->getOne('projectOperations', ['projectOperations_key', 'projectOperations_result']);
        $undo = null;
        if ($last) {
            $delta = json_decode($last['projectOperations_result'], true)['changes']; $current = array_column($items, null, 'id');
            if ($delta && !array_filter($delta, fn($d) => !isset($current[$d['id']]) || $current[$d['id']]['asset'] !== $d['asset'] || $current[$d['id']]['revision'] !== $d['revision'] || $current[$d['id']]['station'] !== $d['after'])) $undo = $last['projectOperations_key'];
        }
        return ['items' => $items, 'groups' => $groups, 'stations' => $stations, 'editable' => $canEdit && !$record['projects_archived'], 'undo' => $undo];
    }
    public function mutate(int $project, string $action, array $input, string $key, callable $audit): array
    {
        if (!in_array($action, ['move', 'undo'], true)) throw new InvalidArgumentException('Unbekannte Materialaktion.');
        $ops = new ProjectOperations($this->db, $this->instance, $this->user);
        return $ops->run($project, 'material-' . $action, $input, $key, function () use ($project, $action, $input, $ops, $audit) {
            $items = $input['items'] ?? [];
            if ($action === 'undo') {
                $operation = TaskPlanning::text($input['operation'] ?? '', 64, true);
                $this->db->where('instances_id', $this->instance); $this->db->where('projects_id', $project); $this->db->where('users_userid', $this->user);
                $this->db->where('projectOperations_key', $operation); $this->db->where('projectOperations_action', 'material-move');
                $receipt = $this->db->getOne('projectOperations');
                if (!$receipt) throw new OutOfBoundsException('Bewegung nicht gefunden.');
                $items = array_map(fn($d) => ['id' => $d['id'], 'asset' => $d['asset'], 'revision' => $d['revision'], 'station' => $d['after'], 'destination' => $d['before']], json_decode($receipt['projectOperations_result'], true)['changes']);
            }
            if (!is_array($items) || !array_is_list($items) || !$items || count($items) > 2000) throw new InvalidArgumentException('Bitte wähle 1–2000 Geräte.');
            $changes = []; $seen = [];
            foreach ($items as $item) {
                if (!is_array($item)) throw new InvalidArgumentException('Ungültiges Gerät.');
                $id = TaskPlanning::id($item['id'] ?? null);
                if (isset($seen[$id])) throw new InvalidArgumentException('Gerät doppelt ausgewählt.'); $seen[$id] = true;
                $row = $this->db->rawQueryOne('SELECT a.*, d.instances_id AS owner FROM assetsAssignments a JOIN assets d ON d.assets_id=a.assets_id AND d.assets_deleted=0 WHERE a.assetsAssignments_id=? AND a.projects_id=? AND a.assetsAssignments_deleted=0 FOR UPDATE', [$id, $project]);
                if (!$row) throw new OutOfBoundsException('Gerät nicht mehr im Projekt.');
                if (($item['revision'] ?? null) !== (int)$row['assetsAssignments_revision'] || ($item['station'] ?? null) !== (int)$row['assetsAssignmentsStatus_id'] ||
                    (isset($item['asset']) && $item['asset'] !== (int)$row['assets_id'])) throw new DomainException('Material inzwischen geändert. Bitte Verteilung prüfen.');
                $destination = $action === 'undo' ? $item['destination'] : TaskPlanning::id($input['destination'] ?? null);
                if ($destination !== 0) {
                    $this->db->where('assetsAssignmentsStatus_id', $destination); $this->db->where('instances_id', $row['owner']); $this->db->where('assetsAssignmentsStatus_deleted', 0);
                    if (!$this->db->getOne('assetsAssignmentsStatus')) throw new InvalidArgumentException('Zielstation gehört nicht zu diesem Gerät oder wurde entfernt.');
                }
                $before = (int)$row['assetsAssignmentsStatus_id'];
                if ($before === $destination) continue;
                $revision = (int)$row['assetsAssignments_revision'] + 1;
                $this->db->where('assetsAssignments_id', $id);
                $ops->must($this->db->update('assetsAssignments', ['assetsAssignmentsStatus_id' => $destination ?: null, 'assetsAssignments_revision' => $revision]));
                $changes[] = ['id' => $id, 'asset' => (int)$row['assets_id'], 'before' => $before, 'after' => $destination, 'revision' => $revision];
            }
            if ($changes) $audit($changes);
            return ['changes' => $changes];
        });
    }
}
