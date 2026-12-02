<?php
declare(strict_types=1);

/** Sessions share the durable application database, including across app container replacements. */
final class DatabaseSessionHandler implements SessionHandlerInterface, SessionUpdateTimestampHandlerInterface
{
    private ?string $lock = null;
    public function __construct(private PDO $db) {}
    public function open(string $path, string $name): bool { return true; }
    public function close(): bool
    {
        if ($this->lock !== null) {
            $this->query('SELECT RELEASE_LOCK(?)', [$this->lock]);
            $this->lock = null;
        }
        return true;
    }
    private function query(string $sql, array $params = []): PDOStatement
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);
        return $statement;
    }
    private function acquire(string $id): void
    {
        $name = 'session:' . substr(hash('sha256', $id), 0, 56);
        if ($this->lock === $name) return;
        $this->close();
        // Match file-session serialisation, preventing parallel tabs from overwriting one another.
        if ((int)$this->query('SELECT GET_LOCK(?, 15)', [$name])->fetchColumn() !== 1) {
            throw new RuntimeException('Session is busy. Please retry.');
        }
        $this->lock = $name;
    }
    public function validateId(string $id): bool
    {
        $this->acquire($id);
        return (bool)$this->query('SELECT 1 FROM webSessions WHERE id=? AND expires>?', [$id, time()])->fetchColumn();
    }
    public function read(string $id): string|false
    {
        $this->acquire($id);
        $data = $this->query('SELECT data FROM webSessions WHERE id=? AND expires>?', [$id, time()])->fetchColumn();
        return $data === false ? '' : $data;
    }
    public function write(string $id, string $data): bool
    {
        $this->acquire($id);
        $this->query('INSERT INTO webSessions (id,data,expires) VALUES (?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data), expires=VALUES(expires)',
            [$id, $data, time() + WebSession::LIFETIME]);
        return true;
    }
    public function updateTimestamp(string $id, string $data): bool { return $this->write($id, $data); }
    public function destroy(string $id): bool
    {
        $this->query('DELETE FROM webSessions WHERE id=?', [$id]);
        return true;
    }
    public function gc(int $max_lifetime): int|false
    {
        $this->query('DELETE FROM authRememberTokens WHERE expires<?', [time()]);
        return $this->query('DELETE FROM webSessions WHERE expires<?', [time()])->rowCount();
    }
}
