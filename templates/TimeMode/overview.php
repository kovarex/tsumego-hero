<?php

use App\Utility\Asset;
use App\Utility\ViteManifest;

/**
 * @var \App\View\AppView $this
 * @var bool $hasFinishedSesssion
 * @var string $lastTimeModeCategoryID
 * @var array $solvedMap
 * @var array<\App\Model\Entity\TimeModeCategory> $timeModeCategories
 * @var array $timeModeRanks
 * @var int|null $challengeInProgressID The challenge whose run the player is in the middle of
 * @var string|null $challengeInProgressTitle Its title, ChallengeTable::title()
 */

//The best rank the player passed in each category, which the account bar shows
$bestSolvedRankByCategory = [];
foreach ($timeModeCategories as $timeModeCategory)
	if ($bestSolvedRankID = $solvedMap[$timeModeCategory->id]['best-solved-rank'] ?? null)
		$bestSolvedRankByCategory[$timeModeCategory->id] = $solvedMap[$timeModeCategory->id][$bestSolvedRankID];
?>
<div class="legacy-center">
	<h2>Time Mode Select</h2>
</div>
<br>
<div class="legacy-center">
	<a class="btn btn--pill is-selected" href="#" aria-current="page">Select</a>
	<?php if ($hasFinishedSesssion): ?>
		<a class="btn btn--pill" href="/timeMode/result">Results</a>
	<?php else: ?>
		<a class="btn btn--pill" aria-disabled="true" title="No finished session yet">Results</a>
	<?php endif; ?>
	<a class="btn" href="/challenges">Challenge a friend</a>
</div>
<?php if ($challengeInProgressID): ?>
<p class="hint legacy-center" id="challenge-in-progress">
	You are in the middle of <a href="/challenges/<?= $challengeInProgressID ?>"><?= h((string) $challengeInProgressTitle) ?></a>:
	<a href="/timeMode/play">continue it</a>. Starting a time mode run ends it, and the problems you didn't play get no points.
</p>
<?php endif; ?>
<br><br>
<div class="legacy-center">
	<?php foreach ($timeModeCategories as $timeModeCategory): ?>
	<img id="timeMode<?php echo $timeModeCategory->id; ?>" class="time-mode-overview__category-image" src="<?php echo Asset::url('/img/timeMode' . $timeModeCategory->id . '2.png'); ?>" width="200">
	<?php endforeach; ?>
</div>
<br><br>
<?php foreach ($timeModeCategories as $timeModeCategory): ?>
<div id="time-mode<?php echo $timeModeCategory->id; ?>" class="time-mode-overview__category">
	<?php
	$unlocked = true; // the first rank is always unlocked, then the one after each passed one
	foreach ($timeModeRanks as $timeModeRank):
		$rank = $timeModeRank['name'];
		$rankID = $timeModeRank['id'];
	?>
	<div class="time-mode__rank" id="rank-selector-<?php echo $timeModeCategory->id; ?>-<?php echo $rankID; ?>">
		<?php if ($unlocked): ?>
		<a class="time-mode__rank-link" href="/timeMode/start?categoryID=<?php echo $timeModeCategory->id; ?>&rankID=<?php echo $rankID; ?>">
			<img src="<?php echo Asset::url('/img/rankButton' . $rank . '.png'); ?>" data-hover-src="<?php echo Asset::url('/img/rankButton' . $rank . 'hover.png'); ?>">
			<div class="time-mode__rank-count"> <img class="time-mode-icon" src="<?php echo Asset::url('/img/timeModeStored.png'); ?>"><?php echo $timeModeRank['tsumego_count']; ?></div>
		</a>
		<?php else: ?>
		<img src="<?php echo Asset::url('/img/rankButton' . $rank . 'inactive.png'); ?>">
		<div class="time-mode__rank-count"> <img class="time-mode-icon" src="<?php echo Asset::url('/img/timeModeStored.png'); ?>"><?php echo $timeModeRank['tsumego_count']; ?></div>
		<?php endif; ?>
	</div>
	<?php
		$unlocked = isset($solvedMap[$timeModeCategory->id][$rankID]);
	endforeach;
	?>
</div>
<?php endforeach; ?>
<?php echo ViteManifest::legacyScript('time-mode'); ?>
<script>
	initTimeModeOverview(<?php echo json_encode([
		'categoryIDs' => array_map(fn($timeModeCategory) => $timeModeCategory->id, $timeModeCategories),
		'lastCategoryID' => (int) $lastTimeModeCategoryID,
		'bestSolvedRankByCategory' => (object) $bestSolvedRankByCategory,
	], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT); ?>);
</script>
