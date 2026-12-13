<?php
/** Inventory is visible to business members; lending also needs assignment permission in its owner business. */
function inventoryInstance($auth, $id, bool $assign = false)
{
    if (!is_scalar($id) || !ctype_digit((string)$id)) return false;
    foreach ($auth->data['instances'] as $instance) {
        if ((int)$instance['instances_id'] !== (int)$id) continue;
        if ($assign && !in_array('PROJECTS:PROJECT_ASSETS:CREATE:ASSIGN_AND_UNASSIGN', $instance['permissions'] ?? [], true)) return false;
        return $instance;
    }
    return false;
}
