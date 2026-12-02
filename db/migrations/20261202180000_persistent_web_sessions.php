<?php
declare(strict_types=1);
use Phinx\Migration\AbstractMigration;

final class PersistentWebSessions extends AbstractMigration
{
    public function change(): void
    {
        $this->table('webSessions', ['id' => false, 'primary_key' => ['id']])
            ->addColumn('id', 'string', ['limit' => 128, 'null' => false])
            ->addColumn('data', 'text', ['limit' => 16777215])
            ->addColumn('expires', 'biginteger')
            ->addIndex(['expires'])->create();
        $this->table('authRememberTokens', ['id' => false, 'primary_key' => ['selector']])
            ->addColumn('selector', 'string', ['limit' => 32, 'null' => false])
            ->addColumn('validatorHash', 'string', ['limit' => 64])
            ->addColumn('previousHash', 'string', ['limit' => 64, 'null' => true])
            ->addColumn('previousUntil', 'biginteger', ['default' => 0])
            ->addColumn('expires', 'biginteger')
            ->addColumn('users_userid', 'integer')
            ->addColumn('authTokens_id', 'integer')
            ->addColumn('credentialHash', 'string', ['limit' => 64])
            ->addColumn('valid', 'boolean', ['default' => true])
            ->addIndex(['users_userid'])->addIndex(['expires'])->create();
    }
}
