<?php
declare(strict_types=1);
require_once __DIR__ . '/ProjectOperations.php';
require_once __DIR__ . '/bCMS/projectFinance.php';

use Money\Currency;
use Money\Money;

/** Project-only positions deliberately never enter assets or assetsAssignments. */
final class ProjectCustomMaterial
{
    public function __construct(private $db, private int $instance, private int $user) {}

    public function items(int $project): array
    {
        (new TaskPlanning($this->db, $this->instance, $this->user))->project($project);
        $rows = $this->db->rawQuery('SELECT m.projectMaterials_id AS id, m.projectMaterials_name AS name,
            m.projectMaterials_quantity AS quantity, m.projectMaterials_unit AS unit, m.projectMaterials_description AS description,
            m.assetCategories_id AS category, c.assetCategories_name AS categoryName, m.assetGroups_id AS `group`, g.assetGroups_name AS groupName,
            m.projectMaterials_unitPrice AS unitPrice, m.projectMaterials_discount AS discount, m.projectMaterials_note AS note,
            m.projectMaterials_sort AS sort, m.projectMaterials_checked AS checked, m.projectMaterials_revision AS revision
            FROM projectMaterials m JOIN projects p ON p.projects_id=m.projects_id
            LEFT JOIN assetCategories c ON c.assetCategories_id=m.assetCategories_id
            LEFT JOIN assetGroups g ON g.assetGroups_id=m.assetGroups_id
            WHERE p.projects_id=? AND p.instances_id=? AND p.projects_deleted=0 AND m.projectMaterials_deleted=0
            ORDER BY m.projectMaterials_sort, m.projectMaterials_id', [$project, $this->instance]);
        foreach ($rows as &$row) {
            foreach (['id', 'sort', 'revision'] as $key) $row[$key] = (int)$row[$key];
            foreach (['category', 'group'] as $key) $row[$key] = $row[$key] === null ? null : (int)$row[$key];
            $row['unitPrice'] = (string)$row['unitPrice'];
        }
        return $rows;
    }

    public static function amounts(array $row, Currency $currency): array
    {
        // Same project-wide fixed-price behaviour as assetsAssignments_customPrice.
        $unit = new Money($row['unitPrice'], $currency);
        $discountUnit = $unit->multiply((string)(1 - (float)$row['discount'] / 100));
        return ['unitAmount' => $unit, 'price' => $unit->multiply($row['quantity']),
            'discountUnitPrice' => $discountUnit, 'discountPrice' => $discountUnit->multiply($row['quantity'])];
    }

    public static function decimal($value, int $places, bool $positive = false, int $maximum = 1000000): string
    {
        if ((!is_string($value) && !is_int($value)) || !preg_match('/^\d{1,9}(?:[.,]\d{1,' . $places . '})?$/D', (string)$value)) throw new InvalidArgumentException('Ungültige Menge oder Preisangabe.');
        $value = str_replace(',', '.', (string)$value);
        if ((float)$value > $maximum || ($positive && (float)$value <= 0)) throw new InvalidArgumentException('Menge oder Betrag außerhalb des zulässigen Bereichs.');
        return $value;
    }

    public function document(int $project): array
    {
        $items = $this->items($project);
        $categories = $this->db->rawQuery('SELECT c.assetCategories_id AS id, c.assetCategories_name AS name, g.assetCategoriesGroups_name AS parent
            FROM assetCategories c JOIN assetCategoriesGroups g ON g.assetCategoriesGroups_id=c.assetCategoriesGroups_id
            WHERE (g.instances_id IS NULL OR g.instances_id=?) AND (c.instances_id IS NULL OR c.instances_id=?) AND c.assetCategories_deleted=0 AND g.assetCategoriesGroups_deleted=0 ORDER BY g.assetCategoriesGroups_name,c.assetCategories_rank,c.assetCategories_name', [$this->instance, $this->instance]);
        $this->db->where('instances_id', $this->instance); $this->db->where('assetGroups_deleted', 0);
        $this->db->where('(users_userid IS NULL OR users_userid=?)', [$this->user]);
        $groups = $this->db->get('assetGroups', null, ['assetGroups_id AS id', 'assetGroups_name AS name']);
        return ['items' => $items, 'categories' => $categories, 'groups' => $groups];
    }

    public function mutate(int $project, string $action, array $input, string $key, array $permissions, callable $audit): array
    {
        if (!in_array($action, ['save', 'delete', 'check', 'reorder'], true)) throw new InvalidArgumentException('Unbekannte Materialaktion.');
        $ops = new ProjectOperations($this->db, $this->instance, $this->user);
        return $ops->run($project, 'custom-material-' . $action, $input, $key, function () use ($project, $action, $input, $permissions, $audit, $ops) {
            if ($action === 'reorder') {
                $ids = $input['items'] ?? [];
                $current = $this->items($project);
                if (!is_array($ids) || !array_is_list($ids) || count($ids) !== count($current) || count($ids) > 2000) throw new InvalidArgumentException('Ungültige Sortierung.');
                $seen = [];
                foreach ($ids as $sort => $entry) {
                    if (!is_array($entry)) throw new InvalidArgumentException('Ungültige Sortierung.');
                    $id = TaskPlanning::id($entry['id'] ?? null);
                    if (isset($seen[$id])) throw new InvalidArgumentException('Doppelte Position.');
                    $seen[$id] = true;
                    $row = $this->locked($project, $entry);
                    $this->update($id, ['projectMaterials_sort' => $sort, 'projectMaterials_revision' => (int)$row['projectMaterials_revision'] + 1], $ops);
                }
                $audit($ids);
                return ['changed' => true];
            }
            $old = isset($input['id']) ? $this->locked($project, $input) : null;
            if ($action !== 'save' && !$old) throw new InvalidArgumentException('Position fehlt.');
            if ($action === 'check') {
                $checked = self::decimal($input['checked'] ?? '', 3);
                if ((float)$checked > (float)$old['projectMaterials_quantity']) throw new InvalidArgumentException('Abgehakte Menge ist größer als die Projektmenge.');
                $this->update((int)$old['projectMaterials_id'], ['projectMaterials_checked' => $checked, 'projectMaterials_revision' => (int)$old['projectMaterials_revision'] + 1], $ops);
                $audit(['id' => $old['projectMaterials_id'], 'checked' => $checked]);
                return ['id' => (int)$old['projectMaterials_id']];
            }
            if ($action === 'delete') {
                $data = ['projectMaterials_deleted' => 1, 'projectMaterials_revision' => (int)$old['projectMaterials_revision'] + 1];
            } else {
                $data = [
                    'projectMaterials_name' => TaskPlanning::text($input['name'] ?? '', 255, true),
                    'projectMaterials_quantity' => self::decimal($input['quantity'] ?? '1', 3, true),
                    'projectMaterials_unit' => TaskPlanning::text($input['unit'] ?? 'Stück', 32, true),
                    'projectMaterials_description' => TaskPlanning::text($input['description'] ?? '', 10000),
                    'projectMaterials_note' => TaskPlanning::text($input['note'] ?? '', 10000),
                    'assetCategories_id' => $this->category($input['category'] ?? null),
                    'assetGroups_id' => $this->group($input['group'] ?? null),
                    'projectMaterials_revision' => $old ? (int)$old['projectMaterials_revision'] + 1 : 1,
                ];
                $data['projectMaterials_checked'] = min((float)($old['projectMaterials_checked'] ?? 0), (float)$data['projectMaterials_quantity']);
                $price = $old['projectMaterials_unitPrice'] ?? 0;
                if (isset($input['unitPrice'])) {
                    $amount = self::decimal($input['unitPrice'], 2);
                    $parts = explode('.', $amount);
                    $newPrice = (int)$parts[0] * 100 + (int)str_pad($parts[1] ?? '', 2, '0');
                    if (!$permissions['price'] && $newPrice != $price) throw new InvalidArgumentException('Keine Berechtigung für Preisänderungen.');
                    $price = $newPrice;
                }
                $this->db->where('projects_id', $project);
                $defaultDiscount = $this->db->getValue('projects', 'projects_defaultDiscount');
                $discount = $old['projectMaterials_discount'] ?? $defaultDiscount;
                if (isset($input['discount'])) {
                    $newDiscount = self::decimal($input['discount'], 2, false, 100);
                    if (!$permissions['discount'] && (float)$newDiscount != (float)$discount) throw new InvalidArgumentException('Keine Berechtigung für Rabattänderungen.');
                    $discount = $newDiscount;
                }
                $data['projectMaterials_unitPrice'] = $price;
                $data['projectMaterials_discount'] = $discount;
                if (!$old) {
                    $this->db->where('projects_id', $project);
                    $data['projectMaterials_sort'] = (int)$this->db->getValue('projectMaterials', 'MAX(projectMaterials_sort)') + 1;
                    $data['projects_id'] = $project;
                }
            }
            $id = $old ? (int)$old['projectMaterials_id'] : $this->db->insert('projectMaterials', $data);
            $ops->must($id);
            if ($old) $this->update($id, $data, $ops);
            global $AUTH;
            $currency = new Currency($AUTH->data['instance']['instances_config_currency']);
            $cache = new projectFinanceCacher($project);
            foreach ([$old, $action === 'delete' ? null : $data] as $i => $row) {
                if (!$row) continue;
                $amount = self::amounts(['unitPrice' => $row['projectMaterials_unitPrice'], 'quantity' => $row['projectMaterials_quantity'], 'discount' => $row['projectMaterials_discount']], $currency);
                $cache->adjust('projectsFinanceCache_equipmentSubTotal', $amount['price'], $i === 0);
                $cache->adjust('projectsFinanceCache_equiptmentDiscounts', $amount['price']->subtract($amount['discountPrice']), $i === 0);
            }
            $ops->must($cache->save());
            $audit(['id' => (int)$id, 'action' => $action]);
            return ['id' => (int)$id];
        });
    }

    private function locked(int $project, array $input): array
    {
        $id = TaskPlanning::id($input['id'] ?? null);
        $this->db->where('projectMaterials_id', $id); $this->db->where('projects_id', $project); $this->db->where('projectMaterials_deleted', 0);
        $this->db->setQueryOption('FOR UPDATE'); $row = $this->db->getOne('projectMaterials');
        if (!$row) throw new OutOfBoundsException('Materialposition nicht gefunden.');
        if (($input['revision'] ?? null) !== (int)$row['projectMaterials_revision']) throw new DomainException('Position inzwischen geändert. Bitte neu laden.');
        return $row;
    }
    private function update(int $id, array $data, ProjectOperations $ops): void
    {
        $this->db->where('projectMaterials_id', $id); $ops->must($this->db->update('projectMaterials', $data));
    }
    private function category($id): ?int
    {
        if ($id === null || $id === '') return null;
        $id = TaskPlanning::id($id);
        $row = $this->db->rawQueryOne('SELECT c.assetCategories_id FROM assetCategories c JOIN assetCategoriesGroups g ON g.assetCategoriesGroups_id=c.assetCategoriesGroups_id WHERE c.assetCategories_id=? AND (g.instances_id IS NULL OR g.instances_id=?) AND (c.instances_id IS NULL OR c.instances_id=?) AND c.assetCategories_deleted=0 AND g.assetCategoriesGroups_deleted=0', [$id, $this->instance, $this->instance]);
        if (!$row) throw new InvalidArgumentException('Kategorie gehört nicht zum Projektunternehmen.');
        return $id;
    }
    private function group($id): ?int
    {
        if ($id === null || $id === '') return null;
        $id = TaskPlanning::id($id);
        $this->db->where('assetGroups_id', $id); $this->db->where('instances_id', $this->instance); $this->db->where('assetGroups_deleted', 0);
        $this->db->where('(users_userid IS NULL OR users_userid=?)', [$this->user]);
        if (!$this->db->getOne('assetGroups', ['assetGroups_id'])) throw new InvalidArgumentException('Materialgruppe nicht verfügbar.');
        return $id;
    }
}
