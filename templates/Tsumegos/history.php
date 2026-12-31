<?php

use App\Utility\ChartRenderer;
use App\Utility\TsumegoActivityRenderer;
use App\Utility\TsumegoAttemptsRenderer;

//Everything that happened to a problem: what the admins changed and the versions of its SGF, both for
//admins only, then its rating and the attempts at it.
/**
 * @var \App\View\AppView $this
 * @var \App\Model\Entity\Set $set
 * @var \App\Model\Entity\SetConnection $setConnection
 * @var array $dailyResults
 * @var array $urlParams
 * @var array|null $versions Null for a player who isn't an admin: a version shows the solution
 */

?>
<div class="problem-history">
<h2>History of <a href="/<?php echo $setConnection->id; ?>"><?php echo h($set->title) . ' - ' . $setConnection->num; ?></a></h2>
<?php if ($versions !== null): ?>
	<section id="problem-changes" class="problem-history__part">
		<?php new TsumegoActivityRenderer($urlParams, $setConnection->tsumego_id)->render(); ?>
	</section>
	<section id="problem-versions" class="problem-history__part">
		<h3>SGF versions</h3>
		<?php echo $this->element('Sgfs/versions', ['id' => $setConnection->tsumego_id, 'versions' => $versions, 'problemLinks' => false]); ?>
	</section>
<?php endif; ?>
<?php
echo ChartRenderer::ratingLine('Rating history', $dailyResults);
new TsumegoAttemptsRenderer($urlParams, $setConnection->tsumego_id)->render();
?>
</div>
