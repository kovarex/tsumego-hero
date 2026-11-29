<?php

use App\Utility\AccountWidget;
use App\Utility\Auth;

/**
 * The bar of the signed in player at the right of the header: the name and the level or rating bar.
 * It is drawn as it is when the page starts, so it does not flicker before webroot/js/AccountWidget.js
 * takes it over; its menu is templates/element/account_widget.php.
 * @var \App\View\AppView $this
 * @var array{fillClass: string, ratio: float, text: string, textClass: string, switchText: string, modeSelectorClass: string} $bar See AccountWidget::bar()
 * @var int $unreadMessageCount
 */

$userID = Auth::getUserID();
?>
<div id="account-bar-wrapper" class="account-bar">
	<div class="account-bar__body">
		<div id="account-bar-user" class="account-bar__user account-bar-user-class">
			<a href="/users/view/<?php echo $userID; ?>"><?php echo h(Auth::getUser()['display_name']); ?></a>
		</div>
		<a id="account-bar-messages" class="account-bar__messages" href="/messages"><?php echo AccountWidget::unreadMessagesBadge($unreadMessageCount); ?></a>
		<div id="xp-bar" class="account-bar__bar">
			<div id="xp-bar-fill" class="account-bar__fill <?php echo $bar['fillClass']; ?>" style="width: <?php echo $bar['ratio'] * 100; ?>%">
				<div id="xp-increase-fx" class="account-bar__gain" style="display:none;">
					<div id="xp-increase-fx-flicker">
						<div class="xp-increase-glow1"></div>
						<div class="xp-increase-glow2"></div>
						<div class="xp-increase-glow3"></div>
					</div>
					<div class="xp-increase-glow2"></div>
				</div>
			</div>
		</div>
		<div class="account-bar__caption-box">
			<div id="account-bar-xp" class="account-bar__caption <?php echo $bar['textClass']; ?>"><?php echo h($bar['text']); ?></div>
		</div>
	</div>
</div>
