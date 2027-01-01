<?php

namespace App\Utility;

use App\Model\Table\AdminActivityTable;
use App\Model\Table\UserTable;

//What the admins changed on one problem, on its history page; the log of every problem is AdminActivityRenderer
class TsumegoActivityRenderer extends DataTableRenderer
{
	public function __construct(array $urlParams, int $tsumegoID)
	{
		$this->count = Util::query("SELECT COUNT(*) as total FROM admin_activity WHERE tsumego_id = ?", [$tsumegoID])[0]['total'];
		parent::__construct($urlParams, 'activity_page', 'Admin changes');
		$this->data = Util::query("
SELECT
	admin_activity.created AS created,
	admin_activity_type.id AS type,
	admin_activity_type.name AS readable_type,
	admin_activity.old_value AS old_value,
	admin_activity.new_value AS new_value,
	user.id AS user_id,
	user.display_name AS user_display_name,
	user.picture AS user_picture,
	user.avatar_setting_id AS user_avatar_setting_id,
	user.uploaded_avatar_hash AS user_uploaded_avatar_hash,
	user.external_id AS user_external_id,
	user.email AS user_email,
	user.rating AS user_rating
FROM
	admin_activity
	JOIN admin_activity_type ON admin_activity_type.id = admin_activity.type
	LEFT JOIN user ON user.id = admin_activity.user_id
WHERE admin_activity.tsumego_id = ?
ORDER BY admin_activity.id DESC
LIMIT " . self::$PAGE_SIZE . "
OFFSET " . $this->offset, [$tsumegoID]);
	}

	protected function renderHeader(): void
	{
		echo '<tr><th>Change</th><th>Admin</th><th>Date</th></tr>';
	}

	public function renderItem(int $index, array $item): void
	{
		echo '<td class="problem-history__change">' . AdminActivityTable::renderChange($item) . '</td>';
		echo '<td>' . UserTable::renderLink($item) . '</td>';
		echo '<td><time datetime="' . Util::toIso8601($item['created']) . '" data-format="datetime">' . h($item['created']) . '</time></td>';
	}
}
