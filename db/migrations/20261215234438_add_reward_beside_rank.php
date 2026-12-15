<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

//Whether the play page shows the XP and the rating change of a problem beside its rank on a wide screen, instead of
//only in the popup the rank opens. Off unless the player turns it on in the settings.
final class AddRewardBesideRank extends AbstractMigration
{
	public function up(): void
	{
		$this->execute("ALTER TABLE `user` ADD COLUMN IF NOT EXISTS `show_reward_beside_rank` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Whether the play page shows the XP and rating change beside the rank';");
	}

	public function down(): void
	{
		$this->execute('ALTER TABLE `user` DROP COLUMN `show_reward_beside_rank`;');
	}
}
