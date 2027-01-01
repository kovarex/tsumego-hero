<?php
/**
 * @var \App\View\AppView $this
 * @var int $id
 * @var string $author
 * @var string $historyLink
 * @var array $versions
 */

?>
<div class="legacy-center">
	<p class="title">
		<br>
		Upload History of <?php echo h($author); ?>
		<br><br>
	</p>
	<div class="legacy-left">
		<a href="<?php echo $historyLink; ?>">back</a>
	</div>
	<?php echo $this->element('Sgfs/versions', ['id' => $id, 'versions' => $versions, 'problemLinks' => true]); ?>
</div>
