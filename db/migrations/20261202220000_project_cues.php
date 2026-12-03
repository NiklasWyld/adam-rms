<?php
declare(strict_types=1);
use Phinx\Migration\AbstractMigration;
use Phinx\Db\Adapter\MysqlAdapter;

final class ProjectCues extends AbstractMigration
{
    public function change(): void
    {
        $options = ['encoding' => 'utf8mb4', 'collation' => 'utf8mb4_unicode_ci'];
        $this->table('projectCuePlans', ['id' => 'projectCuePlans_id'] + $options)
            ->addColumn('instances_id', 'integer')->addColumn('projects_id', 'integer')
            ->addColumn('projectCuePlans_data', 'text', ['limit' => MysqlAdapter::TEXT_MEDIUM])
            ->addColumn('projectCuePlans_revision', 'integer', ['default' => 1])
            ->addColumn('projectCuePlans_updated', 'datetime')->addColumn('projectCuePlans_deleted', 'boolean', ['default' => false])
            ->addIndex(['projects_id', 'instances_id'], ['unique' => true])
            ->addForeignKey(['projects_id', 'instances_id'], 'projects', ['projects_id', 'instances_id'], ['delete' => 'RESTRICT', 'update' => 'CASCADE'])->create();
        $this->table('projectCueRuns', ['id' => 'projectCueRuns_id'] + $options)
            ->addColumn('instances_id', 'integer')->addColumn('projects_id', 'integer')->addColumn('users_userid', 'integer')
            ->addColumn('projectCueRuns_name', 'string', ['limit' => 160])
            ->addColumn('projectCueRuns_mode', 'string', ['limit' => 8])->addColumn('projectCueRuns_kind', 'string', ['limit' => 12])
            ->addColumn('projectCueRuns_plan', 'text', ['limit' => MysqlAdapter::TEXT_MEDIUM])
            ->addColumn('projectCueRuns_state', 'text', ['limit' => MysqlAdapter::TEXT_MEDIUM])
            ->addColumn('projectCueRuns_revision', 'integer', ['default' => 1])
            ->addColumn('projectCueRuns_created', 'datetime')->addColumn('projectCueRuns_finished', 'datetime', ['null' => true])
            ->addColumn('projectCueRuns_deleted', 'boolean', ['default' => false])
            ->addIndex(['projects_id', 'instances_id'])
            ->addForeignKey(['projects_id', 'instances_id'], 'projects', ['projects_id', 'instances_id'], ['delete' => 'RESTRICT', 'update' => 'CASCADE'])->create();
        $this->table('projectCueEvents', ['id' => 'projectCueEvents_id'] + $options)
            ->addColumn('projectCueRuns_id', 'integer', ['signed' => false, 'null' => false])->addColumn('users_userid', 'integer')
            ->addColumn('projectCueEvents_action', 'string', ['limit' => 16])
            ->addColumn('projectCueEvents_data', 'text')->addColumn('projectCueEvents_created', 'datetime')
            ->addForeignKey('projectCueRuns_id', 'projectCueRuns', 'projectCueRuns_id', ['delete' => 'RESTRICT', 'update' => 'CASCADE'])
            ->addIndex(['projectCueRuns_id', 'projectCueEvents_id'])->create();
        $this->table('projectCueTemplates', ['id' => 'projectCueTemplates_id'] + $options)
            ->addColumn('instances_id', 'integer')->addColumn('projectCueTemplates_name', 'string', ['limit' => 160])
            ->addColumn('projectCueTemplates_data', 'text', ['limit' => MysqlAdapter::TEXT_MEDIUM])
            ->addColumn('projectCueTemplates_deleted', 'boolean', ['default' => false])->addIndex('instances_id')->create();
    }
}
