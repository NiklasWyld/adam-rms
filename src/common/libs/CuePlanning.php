<?php
declare(strict_types=1);
require_once __DIR__ . '/ProjectOperations.php';
require_once __DIR__ . '/ChannelPlanning.php';

/** Planned cues and immutable performance snapshots, all scoped through the project. */
final class CuePlanning
{
    private TaskPlanning $planning;
    public function __construct(private $db, private int $instance, private int $user)
    { $this->planning = new TaskPlanning($db, $instance, $user); }
    private function scope(string $table, ?int $project = null): void
    {
        $this->db->where('instances_id', $this->instance);
        $this->db->where($table . '_deleted', 0);
        if ($project !== null) $this->db->where('projects_id', $project);
    }
    public static function stableId($value): string
    {
        if (!is_string($value) || !preg_match('/^[a-zA-Z0-9_-]{1,64}$/D', $value)) throw new InvalidArgumentException('Ungültige Cue-ID.');
        return $value;
    }
    private static function rows($value, int $max): array
    {
        if (!is_array($value) || !array_is_list($value) || count($value) > $max) throw new InvalidArgumentException('Ungültige Liste oder zu viele Einträge.');
        return $value;
    }
    public static function normalise(array $input): array
    {
        $out = ['departments' => [], 'groups' => [], 'cues' => []]; $seen = [];
        foreach (['departments' => 40, 'groups' => 500, 'cues' => 3000] as $kind => $max) {
            foreach (self::rows($input[$kind] ?? null, $max) as $row) {
                if (!is_array($row)) throw new InvalidArgumentException('Ungültiger Eintrag.');
                $id = self::stableId($row['id'] ?? null);
                if (isset($seen[$kind][$id])) throw new InvalidArgumentException('IDs müssen innerhalb einer Liste eindeutig sein.');
                $seen[$kind][$id] = true; $entry = ['id' => $id];
                if ($kind === 'departments') {
                    $entry['name'] = TaskPlanning::text($row['name'] ?? '', 80, true);
                    if (!is_string($row['color'] ?? null) || !preg_match('/^#[0-9a-f]{6}$/iD', $row['color'])) throw new InvalidArgumentException('Ungültige Gewerkefarbe.');
                    $entry['color'] = $row['color'];
                } elseif ($kind === 'groups') $entry['title'] = TaskPlanning::text($row['title'] ?? '', 300, true);
                else {
                    foreach (['number' => 32, 'title' => 300, 'trigger' => 2000, 'standby' => 2000, 'notes' => 4000] as $field => $limit)
                        $entry[$field] = TaskPlanning::text($row[$field] ?? '', $limit, in_array($field, ['number', 'title'], true));
                    $entry['group'] = ($row['group'] ?? null) === null || ($row['group'] ?? '') === '' ? null : self::stableId($row['group']);
                    if ($entry['group'] !== null && !isset($seen['groups'][$entry['group']])) throw new InvalidArgumentException('Programmpunkt nicht vorhanden.');
                    $entry['instructions'] = [];
                    foreach (self::rows($row['instructions'] ?? [], 100) as $instruction) {
                        if (!is_array($instruction)) throw new InvalidArgumentException('Ungültige Anweisung.');
                        $iid = self::stableId($instruction['id'] ?? null);
                        if (isset($seen['instructions'][$iid])) throw new InvalidArgumentException('Anweisungs-IDs müssen eindeutig sein.');
                        $seen['instructions'][$iid] = true;
                        $department = self::stableId($instruction['department'] ?? null);
                        if (!isset($seen['departments'][$department])) throw new InvalidArgumentException('Gewerk nicht vorhanden.');
                        $entry['instructions'][] = ['id' => $iid, 'department' => $department,
                            'text' => TaskPlanning::text($instruction['text'] ?? '', 4000, true),
                            'responsible' => TaskPlanning::text($instruction['responsible'] ?? '', 160), 'notes' => TaskPlanning::text($instruction['notes'] ?? '', 2000)];
                    }
                }
                $out[$kind][] = $entry;
            }
        }
        $ordered = [];
        foreach ([null, ...array_column($out['groups'], 'id')] as $group)
            foreach ($out['cues'] as $cue) if ($cue['group'] === $group) $ordered[] = $cue;
        $out['cues'] = $ordered;
        self::encode($out); return $out;
    }
    private static function encode(array $value): string
    {
        $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        if (strlen($encoded) > 2000000) throw new InvalidArgumentException('Die Cue-Liste überschreitet 2 MB.');
        return $encoded;
    }
    public function project(int $id): array { return $this->planning->project($id); }
    public function plan(int $project): array
    {
        $this->planning->project($project); $this->scope('projectCuePlans', $project);
        $row = $this->db->getOne('projectCuePlans');
        if ($row) return json_decode($row['projectCuePlans_data'], true, 32, JSON_THROW_ON_ERROR) + ['revision' => (int)$row['projectCuePlans_revision'], 'updated' => $row['projectCuePlans_updated']];
        $departments = [];
        foreach (['sound' => ['Ton','#246c9c'], 'light' => ['Licht','#926414'], 'video' => ['Video','#7656a3'], 'stage' => ['Bühne','#49734a'], 'direction' => ['Regie','#8e4653'], 'other' => ['Sonstiges','#626a73']] as $id => [$name,$color]) $departments[] = compact('id','name','color');
        return ['revision' => 0, 'updated' => null, 'departments' => $departments, 'groups' => [], 'cues' => []];
    }
    private function run(int $project, int $id): array
    {
        $this->scope('projectCueRuns', $project); $this->db->where('projectCueRuns_id', $id);
        $row = $this->db->getOne('projectCueRuns');
        if (!$row || ($row['projectCueRuns_mode'] === 'solo' && (int)$row['users_userid'] !== $this->user)) throw new OutOfBoundsException('Durchführung nicht gefunden.');
        return $row;
    }
    public function document(int $project, ?int $selected, bool $edit, bool $control): array
    {
        $p = $this->planning->project($project); $plan = $this->plan($project);
        $this->scope('projectCueRuns', $project);
        $this->db->where('(projectCueRuns_mode = ? OR users_userid = ?)', ['shared', $this->user]);
        $this->db->orderBy('projectCueRuns_id', 'DESC');
        $runs = $this->db->get('projectCueRuns', null, ['projectCueRuns_id AS id','projectCueRuns_name AS name','projectCueRuns_mode AS mode','projectCueRuns_kind AS kind','users_userid AS owner','projectCueRuns_finished AS finished']);
        foreach ($runs as &$r) { $r['id'] = (int)$r['id']; $r['owner'] = (int)$r['owner']; } unset($r);
        $run = null;
        if ($selected || $runs) {
            $row = $this->run($project, $selected ?: $runs[0]['id']);
            $run = json_decode($row['projectCueRuns_state'], true, 32, JSON_THROW_ON_ERROR) + [
                'id' => (int)$row['projectCueRuns_id'], 'name' => $row['projectCueRuns_name'], 'mode' => $row['projectCueRuns_mode'], 'kind' => $row['projectCueRuns_kind'],
                'owner' => (int)$row['users_userid'], 'revision' => (int)$row['projectCueRuns_revision'], 'finished' => $row['projectCueRuns_finished'],
                'plan' => json_decode($row['projectCueRuns_plan'], true, 32, JSON_THROW_ON_ERROR),
                'canControl' => !$p['projects_archived'] && (int)$row['users_userid'] === $this->user && ($row['projectCueRuns_mode'] === 'solo' || $control),
            ];
            // Event IDs retain the real GO order, including equal timestamps and repeated cues.
            $this->db->where('projectCueRuns_id', $run['id']); $this->db->where('projectCueEvents_action', 'go');
            $this->db->orderBy('projectCueEvents_id', 'DESC');
            $lastGo = $this->db->getOne('projectCueEvents', ['projectCueEvents_data']);
            $run['lastExecuted'] = $lastGo ? (json_decode($lastGo['projectCueEvents_data'], true)['before'] ?? null) : null;
        }
        $this->scope('projectCueTemplates'); $this->db->orderBy('projectCueTemplates_name','ASC');
        $templates = $this->db->get('projectCueTemplates', null, ['projectCueTemplates_id AS id', 'projectCueTemplates_name AS name']);
        $this->planning->scope('projects'); $this->db->orderBy('projects_name','ASC');
        $projects = $this->db->get('projects', null, ['projects_id AS id','projects_name AS name']);
        return ['plan' => $plan, 'runs' => $runs, 'run' => $run, 'templates' => $templates, 'projects' => $projects,
            'permissions' => ['edit' => $edit && !$p['projects_archived'], 'control' => $control && !$p['projects_archived'], 'operate' => !$p['projects_archived']]];
    }
    private function savePlan(int $project, array $plan, int $revision): void
    {
        if ($this->plan($project)['revision'] !== $revision) throw new DomainException('Die Planung wurde geändert. Deine Eingaben bleiben erhalten; aktuellen Plan vergleichen.');
        $record = ['projectCuePlans_data' => self::encode($plan), 'projectCuePlans_revision' => $revision + 1, 'projectCuePlans_updated' => gmdate('Y-m-d H:i:s')];
        if (!$revision) $saved = $this->db->insert('projectCuePlans', $record + ['projects_id' => $project, 'instances_id' => $this->instance]);
        else { $this->scope('projectCuePlans', $project); $saved = $this->db->update('projectCuePlans', $record); }
        if ($saved === false) throw new RuntimeException('Cue-Plan konnte nicht gespeichert werden.');
    }
    public function mutate(int $project, string $action, array $input, string $key, bool $edit, bool $control): array
    {
        $op = new ProjectOperations($this->db, $this->instance, $this->user);
        return $op->run($project, 'cue-' . $action, $input, $key, function () use ($project,$action,$input,$edit,$control,$op) {
            if (in_array($action, ['save','template','deleteTemplate','import'], true)) {
                if (!$edit) throw new UnexpectedValueException('Keine Berechtigung zur Cue-Planung.');
                $revision = ChannelPlanning::integer($input['revision'] ?? 0, 0, 2147483646);
                if ($action === 'save') {
                    $this->savePlan($project, self::normalise($input['plan'] ?? []), $revision);
                    return ['revision' => $revision + 1];
                }
                elseif ($action === 'template') {
                    $plan = $this->plan($project);
                    if ($plan['revision'] !== $revision) throw new DomainException('Plan vor dem Speichern der Vorlage aktualisieren.');
                    $op->must($this->db->insert('projectCueTemplates', ['instances_id' => $this->instance,
                        'projectCueTemplates_name' => TaskPlanning::text($input['name'] ?? '',160,true), 'projectCueTemplates_data' => self::encode(self::normalise($plan))]));
                } elseif ($action === 'deleteTemplate') {
                    $this->scope('projectCueTemplates'); $this->db->where('projectCueTemplates_id', TaskPlanning::id($input['template'] ?? null));
                    $op->must($this->db->update('projectCueTemplates', ['projectCueTemplates_deleted' => 1]));
                } else {
                    if (isset($input['template'])) {
                        $this->scope('projectCueTemplates'); $this->db->where('projectCueTemplates_id', TaskPlanning::id($input['template']));
                        $row = $this->db->getOne('projectCueTemplates');
                        if (!$row) throw new OutOfBoundsException('Vorlage nicht gefunden.');
                        $source = json_decode($row['projectCueTemplates_data'],true,32,JSON_THROW_ON_ERROR);
                    } else $source = $this->plan(TaskPlanning::id($input['source'] ?? null));
                    $target = self::normalise($this->plan($project)); $map = [];
                    foreach (['departments','groups','cues'] as $kind) foreach ($source[$kind] as $entry) {
                        if ($kind === 'departments') {
                            $match = array_search($entry['name'],array_column($target['departments'],'name'),true);
                            if ($match !== false) { $map['departments'][$entry['id']] = $target['departments'][$match]['id']; continue; }
                        }
                        $old = $entry['id']; $entry['id'] = bin2hex(random_bytes(12)); $map[$kind][$old] = $entry['id'];
                        if ($kind === 'cues') {
                            $entry['group'] = $entry['group'] ? $map['groups'][$entry['group']] : null;
                            foreach ($entry['instructions'] as &$i) { $i['id'] = bin2hex(random_bytes(12)); $i['department'] = $map['departments'][$i['department']]; } unset($i);
                        }
                        $target[$kind][] = $entry;
                    }
                    $this->savePlan($project,self::normalise($target),$revision);
                }
                return [];
            }
            if ($action === 'start') {
                $mode = $input['mode'] ?? ''; $kind = $input['kind'] ?? '';
                if (!in_array($mode,['solo','shared'],true) || !in_array($kind,['rehearsal','show'],true)) throw new InvalidArgumentException('Ungültige Durchführungsart.');
                if ($mode === 'shared' && !$control) throw new UnexpectedValueException('Keine Berechtigung zur gemeinsamen Ablaufsteuerung.');
                $plan = $this->plan($project);
                if (!$plan['cues']) throw new InvalidArgumentException('Zuerst mindestens einen Cue planen.');
                if (($input['planRevision'] ?? null) !== $plan['revision']) throw new DomainException('Die Planung wurde geändert. Bitte vor dem Start aktualisieren.');
                $id = $this->db->insert('projectCueRuns', ['instances_id' => $this->instance, 'projects_id' => $project,'users_userid' => $this->user,
                    'projectCueRuns_name' => TaskPlanning::text($input['name'] ?? '',160,true), 'projectCueRuns_mode' => $mode, 'projectCueRuns_kind' => $kind,
                    'projectCueRuns_plan' => self::encode($plan), 'projectCueRuns_state' => self::encode(['cursor' => $plan['cues'][0]['id'], 'results' => (object)[], 'checks' => (object)[]]), 'projectCueRuns_created' => gmdate('Y-m-d H:i:s')]);
                $op->must($id); return ['run' => (int)$id];
            }
            $id = TaskPlanning::id($input['run'] ?? null); $row = $this->run($project,$id);
            if ($row['projectCueRuns_finished']) throw new DomainException('Diese Durchführung ist abgeschlossen.');
            $plan = json_decode($row['projectCueRuns_plan'],true,32,JSON_THROW_ON_ERROR);
            $state = json_decode($row['projectCueRuns_state'],true,32,JSON_THROW_ON_ERROR);
            $revision = (int)$row['projectCueRuns_revision']; $before = $state['cursor'];
            if ($action === 'check') {
                $cue = array_values(array_filter($plan['cues'],fn($c) => $c['id'] === ($input['cue'] ?? null)))[0] ?? null;
                if (!$cue || !in_array($input['instruction'] ?? null,array_column($cue['instructions'],'id'),true) || !is_bool($input['checked'] ?? null)) throw new InvalidArgumentException('Anweisung nicht vorhanden.');
                $state['checks'][$input['instruction']] = ['checked' => $input['checked'], 'user' => $this->user, 'time' => gmdate('c')];
            } else {
                if ((int)$row['users_userid'] !== $this->user || ($row['projectCueRuns_mode'] === 'shared' && !$control)) throw new UnexpectedValueException('Nur der Ablaufleiter kann diese Durchführung steuern.');
                if (($input['revision'] ?? null) !== $revision) throw new DomainException('Der Ablaufstand wurde geändert. Position prüfen; die Aktion wurde nicht ausgeführt.');
                if ($action === 'move') {
                    if (($input['current'] ?? null) !== $state['cursor']) throw new DomainException('Der aktuelle Cue hat sich geändert.');
                    $ids = array_column($plan['cues'],'id'); $index = array_search($state['cursor'],$ids,true);
                    $command = $input['command'] ?? '';
                    if (in_array($command,['go','skip'],true)) {
                        if ($index === false) throw new DomainException('Alle Cues sind durchlaufen.');
                        $state['results'][$state['cursor']] = ['status' => $command === 'go' ? 'done' : 'skipped', 'time' => gmdate('c'), 'user' => $this->user];
                        $state['cursor'] = $ids[$index+1] ?? null;
                    } elseif ($command === 'back') {
                        if ($index === 0) throw new InvalidArgumentException('Bereits beim ersten Cue.');
                        $state['cursor'] = $index === false ? end($ids) : $ids[$index-1];
                    } elseif ($command === 'jump') {
                        if (!in_array($input['target'] ?? null,$ids,true)) throw new InvalidArgumentException('Ziel-Cue nicht vorhanden.');
                        $state['cursor'] = $input['target'];
                    } else throw new InvalidArgumentException('Unbekannte Ablaufaktion.');
                } elseif ($action !== 'finish') throw new InvalidArgumentException('Unbekannte Cue-Aktion.');
                $revision++;
            }
            $clientTime = $input['at'] ?? null;
            if ($clientTime !== null) { $clientTime = TaskPlanning::text($clientTime,40); if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/D',$clientTime)) throw new InvalidArgumentException('Ungültige Bedienzeit.'); }
            $op->must($this->db->insert('projectCueEvents', ['projectCueRuns_id' => $id, 'users_userid' => $this->user,
                'projectCueEvents_action' => $action === 'move' ? $input['command'] : $action,
                'projectCueEvents_data' => json_encode(['before' => $before, 'after' => $state['cursor'], 'at' => $clientTime, 'instruction' => $input['instruction'] ?? null, 'checked' => $input['checked'] ?? null],JSON_THROW_ON_ERROR), 'projectCueEvents_created' => gmdate('Y-m-d H:i:s')]));
            $this->scope('projectCueRuns',$project); $this->db->where('projectCueRuns_id',$id);
            $op->must($this->db->update('projectCueRuns',['projectCueRuns_state' => self::encode($state),'projectCueRuns_revision' => $revision] + ($action === 'finish' ? ['projectCueRuns_finished' => gmdate('Y-m-d H:i:s')] : [])));
            return ['run' => $id];
        });
    }
    public function events(int $project, int $run): array
    {
        $this->planning->project($project); $this->run($project,$run);
        $this->db->where('projectCueRuns_id',$run); $this->db->orderBy('projectCueEvents_id','ASC');
        return $this->db->get('projectCueEvents',null,['users_userid AS user','projectCueEvents_action AS action','projectCueEvents_data AS data','projectCueEvents_created AS time']);
    }
}
