<?php
declare(strict_types=1);
use Phinx\Migration\AbstractMigration;

final class ProjectCustomMaterial extends AbstractMigration
{
    public function change(): void
    {
        $this->table('projectMaterials', ['id' => 'projectMaterials_id'])
            ->addColumn('projects_id', 'integer')
            ->addColumn('projectMaterials_name', 'string', ['limit' => 255])
            ->addColumn('projectMaterials_quantity', 'decimal', ['precision' => 12, 'scale' => 3, 'default' => 1])
            ->addColumn('projectMaterials_unit', 'string', ['limit' => 32, 'default' => 'Stück'])
            ->addColumn('projectMaterials_description', 'text', ['null' => true])
            ->addColumn('assetCategories_id', 'integer', ['null' => true])
            ->addColumn('assetGroups_id', 'integer', ['null' => true])
            ->addColumn('projectMaterials_unitPrice', 'biginteger', ['default' => 0])
            ->addColumn('projectMaterials_discount', 'decimal', ['precision' => 5, 'scale' => 2, 'default' => 0])
            ->addColumn('projectMaterials_note', 'text', ['null' => true])
            ->addColumn('projectMaterials_sort', 'integer', ['default' => 0])
            ->addColumn('projectMaterials_checked', 'decimal', ['precision' => 12, 'scale' => 3, 'default' => 0])
            ->addColumn('projectMaterials_revision', 'integer', ['default' => 1])
            ->addColumn('projectMaterials_deleted', 'boolean', ['default' => 0])
            ->addIndex(['projects_id', 'projectMaterials_deleted', 'projectMaterials_sort'])
            ->create();
    }
}
