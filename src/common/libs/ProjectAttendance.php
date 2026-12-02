<?php
declare(strict_types=1);
require_once __DIR__ . '/ProjectOperations.php';
require_once __DIR__ . '/ShiftPlanning.php';

final class ProjectAttendance
{
    public function __construct(private $db, private int $instance, private int $user) {}
    public function document(int $project, bool $editable): array
    {
        $plan = (new ShiftPlanning($this->db, $this->instance))->document($project, false, false, true);
        $plan['editable'] = $editable && !$plan['project']['projects_archived'];
        $plan['members'] = $plan['editable'] ? (new TaskPlanning($this->db, $this->instance, $this->user))->members() : [];
        $rows = $this->db->rawQuery('SELECT a.*, TRIM(CONCAT(u.users_name1, " ", u.users_name2)) AS updatedByName FROM projectAttendance a JOIN projectShifts s USING (projectShifts_id) LEFT JOIN users u ON u.users_userid=a.projectAttendance_updatedBy WHERE s.projects_id=? AND s.instances_id=?', [$project, $this->instance]);
        $actual = [];
        foreach ($rows as $row) $actual[$row['projectShifts_id']][$row['projectAttendance_person']] = $row;
        foreach ($plan['shifts'] as &$shift) {
            $people = [];
            foreach ($shift['assignments'] as $member) $people['u' . $member['id']] = [
                'person' => 'u' . $member['id'], 'name' => $member['name'], 'role' => $member['role'], 'planned' => true,
                'plannedAtCapture' => true, 'status' => 'unknown', 'revision' => 0, 'arrival' => null, 'departure' => null, 'note' => '', 'updatedBy' => null, 'updated' => null,
            ];
            foreach ($actual[$shift['id']] ?? [] as $person => $row) {
                $people[$person] = [
                    'person' => $person, 'name' => $row['projectAttendance_name'], 'role' => $people[$person]['role'] ?? $row['projectAttendance_role'],
                    'planned' => isset($people[$person]), 'plannedAtCapture' => (bool)$row['projectAttendance_planned'],
                    'status' => $row['projectAttendance_status'], 'revision' => (int)$row['projectAttendance_revision'],
                    'arrival' => self::displayTime($row['projectAttendance_arrival']), 'departure' => self::displayTime($row['projectAttendance_departure']),
                    'note' => $row['projectAttendance_note'] ?? '', 'updatedBy' => $row['updatedByName'], 'updated' => $row['projectAttendance_updated'],
                ];
            }
            $shift['attendance'] = array_values($people);
        }
        return $plan;
    }
    private static function displayTime(?string $date): ?string { return $date ? substr(str_replace(' ', 'T', $date), 0, 16) : null; }
    public function save(int $project, array $input, string $key, callable $audit): array
    {
        $ops = new ProjectOperations($this->db, $this->instance, $this->user);
        return $ops->run($project, 'attendance', $input, $key, function () use ($project, $input, $audit, $ops) {
            $shift = TaskPlanning::id($input['shift'] ?? null);
            $this->db->where('projectShifts_id', $shift); $this->db->where('projects_id', $project); $this->db->where('instances_id', $this->instance); $this->db->where('projectShifts_deleted', 0);
            if (!$this->db->getOne('projectShifts')) throw new OutOfBoundsException('Schicht nicht gefunden.');
            $entries = $input['entries'] ?? null;
            if (!is_array($entries) || !array_is_list($entries) || !$entries || count($entries) > 500) throw new InvalidArgumentException('Bitte wähle 1–500 Personen.');
            $members = array_column((new TaskPlanning($this->db, $this->instance, $this->user))->members(), 'name', 'id');
            $this->db->where('projectShifts_id', $shift); $this->db->where('projectShiftAssignments_deleted', 0);
            $planned = array_column($this->db->get('projectShiftAssignments'), 'projectShiftAssignments_role', 'users_userid');
            $changes = []; $seen = [];
            foreach ($entries as $entry) {
                if (!is_array($entry)) throw new InvalidArgumentException('Ungültige Anwesenheit.');
                $person = $entry['person'] ?? null;
                if (!is_string($person) || !preg_match('/^(u[1-9][0-9]{0,9}|e[a-f0-9]{32})$/D', $person) || isset($seen[$person])) throw new InvalidArgumentException('Ungültige oder doppelte Person.');
                $seen[$person] = true;
                $this->db->where('projectShifts_id', $shift); $this->db->where('projectAttendance_person', $person); $this->db->setQueryOption('FOR UPDATE');
                $old = $this->db->getOne('projectAttendance');
                $revision = $entry['revision'] ?? null;
                if (!is_int($revision) || $revision < 0 || $revision !== (int)($old['projectAttendance_revision'] ?? 0)) throw new DomainException('Anwesenheit inzwischen geändert. Bitte aktuellen Stand prüfen.');
                $user = $person[0] === 'u' ? TaskPlanning::id(substr($person, 1)) : null;
                if (!$old && $user && !isset($members[$user])) throw new InvalidArgumentException('Bitte wähle ein aktives Mitglied dieses Unternehmens.');
                $status = $entry['status'] ?? ($old['projectAttendance_status'] ?? 'unknown');
                if (!in_array($status, ['unknown', 'present', 'absent'], true)) throw new InvalidArgumentException('Ungültiger Anwesenheitsstatus.');
                $values = [
                    'projectAttendance_status' => $status, 'projectAttendance_revision' => $revision + 1,
                    'projectAttendance_updatedBy' => $this->user, 'projectAttendance_updated' => date('Y-m-d H:i:s'),
                ];
                foreach (['arrival', 'departure'] as $field) if (array_key_exists($field, $entry)) {
                    $time = TaskPlanning::date($entry[$field], 'Y-m-d\TH:i');
                    $values['projectAttendance_' . $field] = $time ? str_replace('T', ' ', $time) . ':00' : null;
                }
                if (array_key_exists('note', $entry)) $values['projectAttendance_note'] = TaskPlanning::text($entry['note'], 2000);
                $current = array_replace($old ?: [], $values);
                if (!empty($current['projectAttendance_arrival']) && !empty($current['projectAttendance_departure']) && $current['projectAttendance_departure'] < $current['projectAttendance_arrival']) throw new InvalidArgumentException('Der Abgang liegt vor der Ankunft.');
                if ($old) {
                    $this->db->where('projectShifts_id', $shift); $this->db->where('projectAttendance_person', $person); $ops->must($this->db->update('projectAttendance', $values));
                } else {
                    $values += ['projectShifts_id' => $shift, 'projectAttendance_person' => $person, 'users_userid' => $user,
                        'projectAttendance_name' => $user ? $members[$user] : TaskPlanning::text($entry['name'] ?? '', 255, true),
                        'projectAttendance_role' => $planned[$user] ?? '', 'projectAttendance_planned' => $user && array_key_exists($user, $planned) ? 1 : 0];
                    $ops->must($this->db->insert('projectAttendance', $values));
                }
                $changes[] = ['person' => $person, 'before' => $old ?: null, 'after' => $values];
            }
            $audit($shift, $changes);
            return ['shift' => $shift, 'changes' => $changes];
        });
    }
}
