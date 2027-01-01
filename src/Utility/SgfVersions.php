<?php

namespace App\Utility;

use Cake\ORM\TableRegistry;
use App\Model\Table\SetConnectionTable;
use App\Model\Table\SgfTable;
use App\Model\Table\UserTable;

//The versions of the SGF of a problem (Tsumegos/history.php) or by a player (Sgfs/view.php), as
//element/Sgfs/versions.php lists them. The rejected ones are left out.
class SgfVersions
{
	public static function ofProblem(int $tsumegoID): array
	{
		return self::describe(self::newest(['tsumego_id' => $tsumegoID]));
	}

	public static function ofUser(int $userID): array
	{
		return self::describe(self::newest(['user_id' => $userID]));
	}

	//The newest 100 versions the conditions pick, as the rows of the database: describe() adds what the list shows.
	private static function newest(array $conditions): array
	{
		return TableRegistry::getTableLocator()->get('Sgf')->find()
			->where($conditions + ['sgf_status_id !=' => SgfTable::STATUS_REJECTED])
			->orderByDesc('id')
			->limit(100)
			->disableHydration()
			->disableResultsCasting()
			->toArray();
	}

	//Adds what the list shows of each version: its author, the problem as its collection shows it, the
	//number of the version among those of the problem that weren't rejected (the versions come newest
	//first) and the accepted version before it to compare with. Each is read for all the versions at once.
	private static function describe(array $versions): array
	{
		if (empty($versions))
			return [];
		$tsumegoIDs = array_values(array_unique(array_map(fn($version) => (int) $version['tsumego_id'], $versions)));
		$tsumegoPlaceholders = implode(',', array_fill(0, count($tsumegoIDs), '?'));

		$userNames = [];
		$userIDs = array_values(array_unique(array_filter(array_map(fn($version) => $version['user_id'] === null ? null : (int) $version['user_id'], $versions))));
		if (!empty($userIDs))
			foreach (TableRegistry::getTableLocator()->get('User')->find()->where(['id IN' => $userIDs])->all() as $user)
				$userNames[$user->id] = UserTable::displayName(UserTable::rowOf($user));

		$shownIn = [];
		foreach (Util::query('SELECT tsumego.id AS tsumego_id, sc.num, s.title, s.title2 FROM tsumego'
			. ' JOIN set_connection sc ON sc.id = ' . SetConnectionTable::displaySetConnectionIdSql('tsumego.id')
			. ' JOIN `set` s ON s.id = sc.set_id'
			. " WHERE tsumego.id IN ($tsumegoPlaceholders)", $tsumegoIDs) as $row)
				$shownIn[(int) $row['tsumego_id']] = $row;

		$versionCounts = [];
		$acceptedIDs = [];
		foreach (Util::query("SELECT id, tsumego_id, sgf_status_id FROM sgf WHERE tsumego_id IN ($tsumegoPlaceholders) AND sgf_status_id != ? ORDER BY id",
			[...$tsumegoIDs, SgfTable::STATUS_REJECTED]) as $row)
		{
			$tsumegoID = (int) $row['tsumego_id'];
			$versionCounts[$tsumegoID] = ($versionCounts[$tsumegoID] ?? 0) + 1;
			if ((int) $row['sgf_status_id'] === SgfTable::STATUS_ACCEPTED)
				$acceptedIDs[$tsumegoID][] = (int) $row['id'];
		}

		$newerVersions = [];
		foreach ($versions as &$version)
		{
			$tsumegoID = (int) $version['tsumego_id'];
			// an automatic version has no user
			$version['user'] = $version['user_id'] === null ? '' : ($userNames[(int) $version['user_id']] ?? '');
			$version['title'] = $shownIn[$tsumegoID]['title'] . ' ' . $shownIn[$tsumegoID]['title2'] . ' #' . $shownIn[$tsumegoID]['num'];
			$version['num'] = (int) $shownIn[$tsumegoID]['num'];
			$version['version'] = $versionCounts[$tsumegoID] - ($newerVersions[$tsumegoID] ?? 0);
			$newerVersions[$tsumegoID] = ($newerVersions[$tsumegoID] ?? 0) + 1;
			$version['delete'] = $version['user_id'] !== null && (int) $version['user_id'] === Auth::getUserID();
			$previousIDs = array_filter($acceptedIDs[$tsumegoID] ?? [], fn($id) => $id < (int) $version['id']);
			$version['diff'] = empty($previousIDs) ? null : max($previousIDs);
		}
		unset($version);
		return $versions;
	}
}
