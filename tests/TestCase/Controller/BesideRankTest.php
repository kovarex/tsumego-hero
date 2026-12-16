<?php

use App\Utility\Auth;
use App\Utility\TsumegoUtil;
use Facebook\WebDriver\WebDriverDimension;

//The settings that show the XP and the rating change of a problem left of its rank on a wide screen, each on its own,
//instead of only in the popup the rank opens
#[RetryOnBrowserFailure]
class BesideRankTest extends IntegrationTestCase
{
	public function testStoresEachChoice(): void
	{
		Auth::logout();
		$context = new ContextPreparator(['user' => ['name' => 'besideRank']]);
		$this->login('besideRank');

		$this->assertSame([0, 0], $this->stored($context), 'Both are off for a new account');
		$this->post('/users/xpBesideRankPreference', ['enabled' => '1']);
		$this->assertSame('{"status":"ok"}', $this->view);
		$this->assertSame([1, 0], $this->stored($context));
		$this->post('/users/ratingBesideRankPreference', ['enabled' => '1']);
		$this->assertSame([1, 1], $this->stored($context));
		$this->post('/users/xpBesideRankPreference', ['enabled' => '0']);
		$this->assertSame([0, 1], $this->stored($context));
	}

	public function testBothAreInThePopupByDefault(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1], 'tsumego' => 1]);
		$this->assertEquals(['xp' => 'popup', 'rating' => 'popup', 'text' => ''], $this->placesAt(1280, $context));
	}

	public function testBothBesideTheRankOnAWideScreen(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1, 'show_xp_beside_rank' => 1, 'show_rating_beside_rank' => 1], 'tsumego' => 1]);
		$places = $this->placesAt(1280, $context);
		$this->assertSame(['line', 'line'], [$places['xp'], $places['rating']]);
		$this->assertTextContains(TsumegoUtil::getXpValue($context->tsumegos[0]) . ' XP', $places['text']);
		$this->assertTextContains('Rating:', $places['text']);
	}

	public function testOnlyTheXPBesideTheRank(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1, 'show_xp_beside_rank' => 1], 'tsumego' => 1]);
		$places = $this->placesAt(1280, $context);
		$this->assertSame(['line', 'popup'], [$places['xp'], $places['rating']]);
		$this->assertStringNotContainsString('Rating:', $places['text']);
	}

	public function testOnlyTheRatingChangeBesideTheRank(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1, 'show_rating_beside_rank' => 1], 'tsumego' => 1]);
		$places = $this->placesAt(1280, $context);
		$this->assertSame(['popup', 'line'], [$places['xp'], $places['rating']]);
		$this->assertStringNotContainsString('XP', $places['text']);
	}

	public function testBothStayInThePopupOnAPhone(): void
	{
		$context = new ContextPreparator(['user' => ['premium' => 1, 'show_xp_beside_rank' => 1, 'show_rating_beside_rank' => 1], 'tsumego' => 1]);
		$places = $this->placesAt(400, $context);
		$this->assertSame(['popup', 'popup'], [$places['xp'], $places['rating']]);
	}

	/** @return array<int> */
	private function stored(ContextPreparator $context): array
	{
		$user = $context->reloadUser();
		return [(int) $user['show_xp_beside_rank'], (int) $user['show_rating_beside_rank']];
	}

	//Where the XP and the rating change are on the play page at the width (popup or the line of the rank), and the text
	//of that line without the rank. Read before the window gets its size back, which can move them back into the popup
	/** @return array<string, string> */
	private function placesAt(int $width, ContextPreparator $context): array
	{
		$browser = Browser::instance();
		$window = $browser->driver->manage()->window();
		$originalSize = $window->getSize();
		try
		{
			$window->setSize(new WebDriverDimension($width, 900));
			$browser->get('/' . $context->tsumegos[0]['set-connections'][0]['id']);
			$browser->waitUntilJs('document.getElementById("xpDisplayText").textContent !== ""');
			return $browser->driver->executeScript(<<<'JS'
				const place = element => element.closest("#playStakeDetails") ? "popup" : "line";
				const line = document.querySelector(".play-stake__line");
				return {
					xp: place(document.getElementById("xpDisplayText")),
					rating: place(document.querySelector(".play-stake__rating-change")),
					text: [...line.children].filter(child => child.id !== "status2").map(child => child.innerText).join(" ")};
				JS);
		}
		finally
		{
			$window->setSize($originalSize);
		}
	}
}
