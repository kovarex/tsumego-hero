<?php

use App\Utility\Auth;
use App\Utility\TsumegoUtil;
use Facebook\WebDriver\WebDriverDimension;

//The setting that shows the XP and the rating change of a problem left of its rank on a wide screen, instead of only in
//the popup the rank opens
#[RetryOnBrowserFailure]
class RewardBesideRankTest extends IntegrationTestCase
{
	public function testStoresTheChoice(): void
	{
		Auth::logout();
		$context = new ContextPreparator(['user' => ['name' => 'rewardBesideRank']]);
		$this->login('rewardBesideRank');

		$this->assertSame(0, (int) $context->reloadUser()['show_reward_beside_rank'], 'It is off for a new account');
		$this->post('/users/rewardBesideRankPreference', ['enabled' => '1']);
		$this->assertSame('{"status":"ok"}', $this->view);
		$this->assertSame(1, (int) $context->reloadUser()['show_reward_beside_rank']);
		$this->post('/users/rewardBesideRankPreference', ['enabled' => '0']);
		$this->assertSame(0, (int) $context->reloadUser()['show_reward_beside_rank']);
	}

	public function testRewardIsInThePopupByDefault(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1], 'tsumego' => 1]);
		$this->assertSame('playStakeDetails', $this->rewardParentAt(1280, $context));
	}

	public function testRewardIsBesideTheRankOnAWideScreen(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1, 'show_reward_beside_rank' => 1], 'tsumego' => 1]);
		$this->assertSame('line', $this->rewardParentAt(1280, $context));
		$this->assertTextContains(TsumegoUtil::getXpValue($context->tsumegos[0]) . ' XP', Browser::instance()->find('#xpDisplay')->getText());
	}

	public function testRewardStaysInThePopupOnAPhone(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1, 'show_reward_beside_rank' => 1], 'tsumego' => 1]);
		$this->assertSame('playStakeDetails', $this->rewardParentAt(400, $context));
	}

	//The element the reward is in on the play page at the width: the popup (playStakeDetails) or the line of the rank
	private function rewardParentAt(int $width, ContextPreparator $context): string
	{
		$browser = Browser::instance();
		$window = $browser->driver->manage()->window();
		$originalSize = $window->getSize();
		try
		{
			$window->setSize(new WebDriverDimension($width, 900));
			$browser->get('/' . $context->tsumegos[0]['set-connections'][0]['id']);
			$browser->waitUntilJs('document.getElementById("xpDisplayText").textContent !== ""');
			return $browser->driver->executeScript('let parent = document.getElementById("xpDisplay").parentElement; return parent.id || "line";');
		}
		finally
		{
			$window->setSize($originalSize);
		}
	}
}
