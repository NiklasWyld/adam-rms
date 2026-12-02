<?php
declare(strict_types=1);
require_once __DIR__ . '/TaskPlanning.php';

/** A durable receipt belongs to one actor and project; mutation and audit commit together. */
final class ProjectOperations
{
    public function __construct(private $db, private int $instance, private int $user) {}
    public function run(int $project, string $action, array $input, string $key, callable $mutate): array
    {
        if (!preg_match('/^[a-zA-Z0-9_-]{16,64}$/D', $key)) throw new InvalidArgumentException('Ungültiger Speicherschlüssel.');
        $hash = hash('sha256', json_encode([$project, $action, $input], JSON_THROW_ON_ERROR));
        $this->db->startTransaction();
        try {
            // Same locking order as TaskPlanning, including retries after a lost response.
            $this->db->where('users_userid', $this->user); $this->db->setQueryOption('FOR UPDATE'); $this->db->getOne('users', ['users_userid']);
            $planning = new TaskPlanning($this->db, $this->instance, $this->user);
            $planning->project($project, false, true);
            $this->db->where('instances_id', $this->instance); $this->db->where('users_userid', $this->user); $this->db->where('projectOperations_key', $key);
            $receipt = $this->db->getOne('projectOperations');
            if ($receipt) {
                if (!hash_equals($receipt['projectOperations_hash'], $hash)) throw new DomainException('Speicherschlüssel bereits für eine andere Änderung verwendet.');
                $this->must($this->db->commit());
                return json_decode($receipt['projectOperations_result'], true, 32, JSON_THROW_ON_ERROR);
            }
            $planning->project($project, true);
            $result = $mutate();
            $this->must($this->db->insert('projectOperations', [
                'instances_id' => $this->instance, 'projects_id' => $project, 'users_userid' => $this->user,
                'projectOperations_key' => $key, 'projectOperations_hash' => $hash, 'projectOperations_action' => $action,
                'projectOperations_result' => json_encode($result, JSON_THROW_ON_ERROR), 'projectOperations_created' => gmdate('Y-m-d H:i:s'),
            ]));
            $this->must($this->db->commit());
            return $result;
        } catch (Throwable $e) { $this->db->rollback(); throw $e; }
    }
    public function must($value): void { if ($value === false) throw new RuntimeException('Operation storage failed.'); }
}
