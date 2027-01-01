<?php

/**
 * Smoke tests - visit all major pages and verify:
 * - No JavaScript errors
 * - CSS is loaded properly
 * - Core functionality works
 */
use App\Model\Table\TimeModeAttemptStatusTable;
use App\Model\Table\TimeModeSessionStatusTable;
use App\Utility\Auth;
use App\Utility\Util;

#[RetryOnBrowserFailure]
class SmokeTest extends IntegrationTestCase
{
	public function testAllMajorPagesLoadWithoutErrors()
	{
		// Create realistic production-like test data
		$context = new ContextPreparator([
			'user' => ['name' => 'smoketest', 'rating' => 1500, 'admin' => true],
			'other-users' => [
				['name' => 'opponent1', 'rating' => 1600],
				['name' => 'opponent2', 'rating' => 1400],
				// Smoke test roles: premium and regular (non-premium) logged-in users
				['name' => 'premiumuser', 'rating' => 1500, 'premium' => 1],
				['name' => 'regularuser', 'rating' => 1500],
			],
			'tsumego' => ['rating' => 1000, 'sets' => [['name' => 'Free Set', 'num' => '1']]],
			// Rating=1500 tsumego needed so ratingMode finds it for user with rating 1500 (range ±240)
			'tsumegos' => [['rating' => 1100], ['rating' => 1200], ['rating' => 1500, 'sets' => [['name' => 'Rating Set', 'num' => 1]]]],
			'tags' => [['name' => 'capture', 'approved' => 1]],
			'day-records' => [['date' => date('Y-m-d')]],
			// Two ranks needed so timeMode/overview hits the BUCKET GROUP BY code path (count==1 uses a simpler query)
			'time-mode-ranks' => ['15k', '14k'],
			'time-mode-sessions' => [
				// In-progress session for timeMode/play
				['category' => 1, 'rank' => '15k', 'status' => TimeModeSessionStatusTable::IN_PROGRESS,
					'attempts' => [['order' => 1, 'status' => TimeModeAttemptStatusTable::QUEUED]]],
				// Finished session for timeMode/result
				['category' => 1, 'rank' => '14k', 'status' => TimeModeSessionStatusTable::SOLVED,
					'attempts' => [['order' => 1, 'status' => TimeModeAttemptStatusTable::SOLVED]]],
			]]);
		$browser = Browser::instance();
		$setConnectionId = $context->tsumegos[0]['set-connections'][0]['id'];
		$setId = $context->tsumegos[0]['sets'][0]['id'];
		$tsumegoId = $context->tsumegos[0]['id'];
		$userId = $context->user['id'];
		$tagId = $context->tags[0]->id;
		$finishedSessionId = $context->timeModeSessions[1]->id;

		// The test scenarios (roles) and the user that plays each one; null = logged out.
		// No hierarchy is assumed between them - each page declares its own set.
		$roles = [
			'admin' => $userId,
			'premium' => ContextPreparator::getUserIdFromName('premiumuser'),
			'regular' => ContextPreparator::getUserIdFromName('regularuser'),
			'anonymous' => null,
		];
		// Common sets derived from $roles so they cannot drift when roles change:
		// $everyone = every scenario, $loggedIn = every scenario that logs a user in.
		$everyone = array_keys($roles);
		$loggedIn = array_keys(array_filter($roles, fn($roleUserId) => $roleUserId !== null));

		// auth - the test scenarios that may view the page. Each page declares its
		// own array of scenarios (no hierarchy assumed); $everyone / $loggedIn are
		// convenience sets for the common cases, e.g. ['admin', 'premium'] for the sandbox.
		$pages = [
			// Core pages
			['url' => '', 'name' => 'Homepage', 'auth' => $everyone],

			// Collections
			['url' => 'sets', 'name' => 'Sets index', 'auth' => $everyone],
			['url' => "sets/view/$setId", 'name' => 'Set view', 'auth' => $everyone],
			['url' => 'sets/view/favorites', 'name' => 'Favorites', 'auth' => $loggedIn],
			['url' => 'sets/sandbox', 'name' => 'Sandbox/premium sets', 'auth' => ['admin', 'premium']],

			// History of a problem, with its changes and SGF versions for admins
			['url' => "tsumegos/history/$setConnectionId", 'name' => 'Problem history', 'auth' => $everyone],

			// Tsumego play
			['url' => $setConnectionId, 'name' => 'Tsumego play', 'auth' => $everyone],
			['url' => 'ratingMode', 'name' => 'Rating mode play', 'auth' => $loggedIn],
			['url' => 'timeMode/overview', 'name' => 'Time mode overview', 'auth' => $loggedIn],
			['url' => 'timeMode/play', 'name' => 'Time mode play', 'auth' => $loggedIn],
			['url' => "timeMode/result/$finishedSessionId", 'name' => 'Time mode result', 'auth' => $loggedIn],

			// Achievements
			['url' => 'achievements', 'name' => 'Achievements', 'auth' => $everyone],
			['url' => 'achievements/view/1', 'name' => 'Achievement detail', 'auth' => $everyone],
			['url' => "achievements/user/$userId", 'name' => 'User achievements', 'auth' => $everyone],

			// User pages
			['url' => "users/view/$userId", 'name' => 'User profile', 'auth' => $everyone],
			['url' => "tags/user/$userId", 'name' => 'User contributions', 'auth' => $everyone],
			['url' => "users/solveHistory/$userId", 'name' => 'Solve history', 'auth' => $everyone],
			['url' => 'users/authors', 'name' => 'About/Authors', 'auth' => $everyone],
			['url' => 'users/highscore', 'name' => 'Level highscore', 'auth' => $everyone],
			['url' => 'users/time_mode', 'name' => 'Time mode highscore', 'auth' => $everyone],
			['url' => 'users/rating', 'name' => 'Rating highscore', 'auth' => $everyone],
			['url' => 'users/achievements', 'name' => 'Achievement highscore', 'auth' => $everyone],
			['url' => 'users/added_tags', 'name' => 'Tag highscore', 'auth' => $everyone],
			['url' => 'users/leaderboard', 'name' => 'Daily leaderboard', 'auth' => $everyone],

			// Auth pages (anonymous-only forms)
			['url' => 'users/login', 'name' => 'Login form', 'auth' => ['anonymous']],
			['url' => 'users/add', 'name' => 'Registration form', 'auth' => ['anonymous']],
			['url' => 'users/resetpassword', 'name' => 'Reset password form', 'auth' => ['anonymous']],
			['url' => 'users/newpassword/invalid-checksum', 'name' => 'New password form (invalid link)', 'auth' => ['anonymous']],

			// User account pages
			['url' => 'users/settings', 'name' => 'Settings', 'auth' => $loggedIn],
			['url' => 'users/delete_account', 'name' => 'Delete account form', 'auth' => $loggedIn],

			// Comments (requires login)
			['url' => 'comments', 'name' => 'Comments', 'auth' => $loggedIn],

			// Tags
			['url' => 'tags/add', 'name' => 'Add tag form', 'auth' => $loggedIn],
			['url' => "tags/view/$tagId", 'name' => 'Tag detail', 'auth' => $everyone],

			// Tutorials
			['url' => 'sites/websitefunctions', 'name' => 'Website functions', 'auth' => $everyone],
			['url' => 'sites/gotutorial', 'name' => 'Go rules tutorial', 'auth' => $everyone],
			['url' => 'sites/impressum', 'name' => 'Legal notice', 'auth' => $everyone],
			['url' => 'sites/privacypolicy', 'name' => 'Privacy policy', 'auth' => $everyone],
			['url' => 'sites/about', 'name' => 'About/Credits', 'auth' => $everyone],

			// Issues
			['url' => 'tsumego-issues', 'name' => 'Issues list', 'auth' => $everyone],
		];

		// One pass per scenario; each pass visits every page that lists that scenario.
		foreach ($roles as $role => $roleUserId)
		{
			$this->switchUser($browser, $roleUserId);
			foreach (array_filter($pages, fn($candidate) => in_array($role, $candidate['auth'], true)) as $page)
				$this->assertPageLoadsOk($browser, $page['url'], $page['name'] . " ($role)", $roleUserId !== null);
		}
	}

	//Test that error pages also render with the site layout (logo, CSS, no JS errors).
	public function testErrorPagesRenderWithLayout()
	{
		new ContextPreparator(['user' => null]);
		$browser = Browser::instance();

		// Navigate directly (not via Browser::get which auto-asserts no errors)
		$browser->driver->get(Util::getMyAddress() . '/nonexistent-page-' . uniqid());

		$this->assertLogoExists($browser, '404 error page');
		$this->assertCssLoaded($browser, '404 error page');
		$browser->assertNoJsErrors();

		$pageSource = $browser->driver->getPageSource();
		$this->assertStringContainsString('Page Not Found', $pageSource, '404 error page should show "Page Not Found"');
	}

	private function assertHttpStatusOk($browser, string $label): void
	{
		$status = $browser->driver->executeScript(
			"var xhr = new XMLHttpRequest(); xhr.open('HEAD', window.location.href, false); xhr.send(); return xhr.status;"
		);
		$this->assertSame(200, $status, "$label: page returned HTTP $status");
	}

	//Switch the PHP-side auth identity and drop stale browser cookies so the
	//next Browser::get() injects the new user. Null userId logs out (anonymous).
	private function switchUser($browser, ?int $userId): void
	{
		Auth::logout();
		if ($userId !== null)
		{
			$_COOKIE['hackedLoggedInUserID'] = (string) $userId;
			$_COOKIE['disable-achievements'] = true;
			Auth::init();
		}
		else
			unset($_COOKIE['hackedLoggedInUserID']);
		$browser->driver->manage()->deleteAllCookies();
	}

	private function assertPageLoadsOk($browser, string $url, string $label, bool $loggedIn = true): void
	{
		if ($loggedIn)
			$browser->get($url);
		else
			$browser->getAnonymous($url);
		$this->assertLogoExists($browser, $label);
		$this->assertCssLoaded($browser, $label);
		$this->assertHttpStatusOk($browser, $label);
		$this->assertNoMissingImages($browser, $label);
	}

	//The pictures a page names: its <img> elements (also the one shown on hover, data-hover-src), the
	//inline styles and the url()s of its style sheets, of this site. A HEAD request for each
	//tells whether it is there.
	private const string READ_IMAGE_URLS = <<<'JS'
		var urls = new Set();
		var add = function(url) {
			if (!url) return;
			var absolute = new URL(url, document.baseURI);
			if (absolute.origin === location.origin && /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(absolute.pathname))
				urls.add(absolute.origin + absolute.pathname);
		};
		var addFromCss = function(text) {
			var pattern = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g, match;
			while ((match = pattern.exec(text)) !== null)
				if (!match[1].startsWith('data:')) add(match[1]);
		};
		document.querySelectorAll('img[src]').forEach(function(image) { add(image.getAttribute('src')); });
		document.querySelectorAll('[data-hover-src]').forEach(function(element) { add(element.dataset.hoverSrc); });
		document.querySelectorAll('[style]').forEach(function(element) { addFromCss(element.getAttribute('style')); });
		for (var sheet of document.styleSheets)
		{
			var rules;
			try { rules = sheet.cssRules; } catch (error) { continue; }
			for (var rule of rules)
			{
				var base = sheet.href || document.baseURI, pattern = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g, match;
				while ((match = pattern.exec(rule.cssText)) !== null)
					if (!match[1].startsWith('data:')) add(new URL(match[1], base).href);
			}
		}
		var missing = [];
		urls.forEach(function(url) {
			var request = new XMLHttpRequest();
			request.open('HEAD', url, false);
			request.send();
			if (request.status !== 200) missing.push(url + ' (' + request.status + ')');
		});
		return missing;
		JS;

	private function assertNoMissingImages($browser, string $label): void
	{
		$missing = $browser->driver->executeScript(self::READ_IMAGE_URLS);
		$this->assertSame([], $missing, "$label: the page names pictures that are not there");
	}

	private function assertLogoExists($browser, $pageName): void
	{
		$logoExists = $browser->driver->executeScript(
			"return document.getElementById('logo1') !== null;"
		);
		$this->assertTrue($logoExists, "$pageName: Logo not found");
	}

	private function assertCssLoaded($browser, $pageName): void
	{
		$bodyBackground = $browser->driver->executeScript(
			"return window.getComputedStyle(document.body).background;"
		);
		$this->assertNotEmpty($bodyBackground, "$pageName: CSS not loaded - body has no background style");
	}
}
