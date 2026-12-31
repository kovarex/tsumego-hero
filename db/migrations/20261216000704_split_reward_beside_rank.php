<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

//The XP and the rating change of a problem are shown beside its rank each by its own setting, instead of both by
//show_reward_beside_rank; who turned that on keeps both
final class SplitRewardBesideRank extends AbstractMigration
{
	public function up(): void
	{
		$this->execute("ALTER TABLE `user` CHANGE COLUMN `show_reward_beside_rank` `show_xp_beside_rank` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Whether the play page shows the XP of a problem beside its rank';");
		$this->execute("ALTER TABLE `user` ADD COLUMN IF NOT EXISTS `show_rating_beside_rank` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Whether the play page shows the rating change of a problem beside its rank';");
		$this->execute('UPDATE `user` SET `show_rating_beside_rank` = `show_xp_beside_rank` WHERE `show_xp_beside_rank` = 1;');
	}

	public function down(): void
	{
		$this->execute('ALTER TABLE `user` DROP COLUMN `show_rating_beside_rank`;');
		$this->execute("ALTER TABLE `user` CHANGE COLUMN `show_xp_beside_rank` `show_reward_beside_rank` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Whether the play page shows the XP and rating change beside the rank';");
	}
}
