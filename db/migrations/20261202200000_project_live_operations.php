<?php
declare(strict_types=1);
use Phinx\Migration\AbstractMigration;

final class ProjectLiveOperations extends AbstractMigration
{
    public function change(): void
    {
        $this->table('assetsAssignments')->addColumn('assetsAssignments_revision', 'integer', ['default' => 1, 'null' => false])->update();
        $this->table('projectAttendance', ['id' => false, 'primary_key' => ['projectShifts_id', 'projectAttendance_person'], 'encoding' => 'utf8mb4', 'collation' => 'utf8mb4_unicode_ci'])
            ->addColumn('projectShifts_id', 'integer', ['null' => false])
            ->addColumn('projectAttendance_person', 'string', ['limit' => 33, 'null' => false])
            ->addColumn('users_userid', 'integer', ['null' => true])
            ->addColumn('projectAttendance_name', 'string', ['limit' => 255, 'null' => false])
            ->addColumn('projectAttendance_role', 'string', ['limit' => 255, 'default' => ''])
            ->addColumn('projectAttendance_planned', 'boolean', ['default' => false])
            ->addColumn('projectAttendance_status', 'string', ['limit' => 12, 'default' => 'unknown'])
            ->addColumn('projectAttendance_arrival', 'datetime', ['null' => true])
            ->addColumn('projectAttendance_departure', 'datetime', ['null' => true])
            ->addColumn('projectAttendance_note', 'text', ['null' => true])
            ->addColumn('projectAttendance_revision', 'integer', ['default' => 1])
            ->addColumn('projectAttendance_updatedBy', 'integer', ['null' => false])
            ->addColumn('projectAttendance_updated', 'datetime', ['null' => false])
            ->addForeignKey('projectShifts_id', 'projectShifts', 'projectShifts_id', ['delete' => 'RESTRICT', 'update' => 'CASCADE'])
            ->addForeignKey('users_userid', 'users', 'users_userid', ['delete' => 'RESTRICT', 'update' => 'CASCADE'])
            ->create();
        $this->table('projectOperations', ['id' => 'projectOperations_id', 'encoding' => 'utf8mb4', 'collation' => 'utf8mb4_unicode_ci'])
            ->addColumn('instances_id', 'integer', ['null' => false])
            ->addColumn('projects_id', 'integer', ['null' => false])
            ->addColumn('users_userid', 'integer', ['null' => false])
            ->addColumn('projectOperations_key', 'string', ['limit' => 64, 'null' => false])
            ->addColumn('projectOperations_hash', 'string', ['limit' => 64, 'null' => false])
            ->addColumn('projectOperations_action', 'string', ['limit' => 32, 'null' => false])
            ->addColumn('projectOperations_result', 'text', ['limit' => \Phinx\Db\Adapter\MysqlAdapter::TEXT_MEDIUM])
            ->addColumn('projectOperations_created', 'datetime', ['null' => false])
            ->addIndex(['instances_id', 'users_userid', 'projectOperations_key'], ['unique' => true])
            ->addIndex(['projects_id', 'projectOperations_created'])
            ->addForeignKey(['projects_id', 'instances_id'], 'projects', ['projects_id', 'instances_id'], ['delete' => 'RESTRICT', 'update' => 'CASCADE'])
            ->create();
    }
}
