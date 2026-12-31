<?php

use App\Model\Table\AdminActivityTypeTable;

//The history page of a problem (Tsumegos/history.php): the changes of the admins, the SGF versions, the rating
class ProblemHistoryTest extends IntegrationTestCase
{
	private const SGF = '(;GM[1]FF[4]SZ[19]C[the solution])';

	private function prepare(bool $isAdmin): ContextPreparator
	{
		return new ContextPreparator([
			'user' => ['name' => 'viewer', 'admin' => $isAdmin],
			'tsumegos' => [
				['set_order' => 1, 'sgf' => self::SGF],
				['set_order' => 2]],
			'admin-activities' => [
				['type' => AdminActivityTypeTable::HINT_EDIT, 'tsumego_id' => true, 'old_value' => 'older hint', 'new_value' => 'middle hint'],
				['type' => AdminActivityTypeTable::HINT_EDIT, 'tsumego_id' => true, 'old_value' => 'middle hint', 'new_value' => 'newest <b>hint</b>'],
				['type' => AdminActivityTypeTable::SET_TITLE_EDIT, 'set_id' => true, 'old_value' => 'old title', 'new_value' => 'new title']]]);
	}

	public function testAnAdminSeesTheChangesOfTheProblemAboveItsVersionsAndRating(): void
	{
		$context = $this->prepare(isAdmin: true);

		$this->get('/tsumegos/history/' . $context->setConnections[0]['id']);

		$this->assertResponseCode(200);
		$this->assertStringContainsString('Admin changes (2)', $this->view);
		//the newest first, escaped, and nothing of the collection
		$newest = strpos($this->view, 'Hint Edit: middle hint → newest &lt;b&gt;hint&lt;/b&gt;');
		$older = strpos($this->view, 'Hint Edit: older hint → middle hint');
		$this->assertNotFalse($newest);
		$this->assertNotFalse($older);
		$this->assertLessThan($older, $newest);
		$this->assertStringNotContainsString('new title', $this->view);
		//the changes, the versions, the rating
		$versions = strpos($this->view, 'id="problem-versions"');
		$this->assertLessThan($versions, $older);
		$this->assertLessThan(strpos($this->view, 'rating-chart'), $versions);
	}

	public function testTheChangesOfAnotherProblemAreNotListed(): void
	{
		$context = $this->prepare(isAdmin: true);

		$this->get('/tsumegos/history/' . $context->setConnections[1]['id']);

		$this->assertStringContainsString('Admin changes (0)', $this->view);
		$this->assertStringNotContainsString('Hint Edit', $this->view);
	}

	//A version shows the solution, and the changes are the admins' own log
	public function testAPlayerSeesOnlyTheRating(): void
	{
		$context = $this->prepare(isAdmin: false);

		$this->get('/tsumegos/history/' . $context->setConnections[0]['id']);

		$this->assertResponseCode(200);
		$this->assertStringContainsString('rating-chart', $this->view);
		$this->assertStringNotContainsString('Hint Edit', $this->view);
		$this->assertStringNotContainsString('problem-versions', $this->view);
		$this->assertStringNotContainsString('the solution', $this->view);
	}
}
