<?php

use App\Model\Table\SgfTable;
use App\Model\Table\UserTable;
use App\Utility\Auth;
use App\Utility\Util;

class SgfsControllerTest extends IntegrationTestCase
{
	public function testUploadHistoryOfADeletedUploader()
	{
		$context = new ContextPreparator([
			'user' => ['name' => 'viewer', 'admin' => true],
			'other-users' => [['name' => 'goner', 'email' => 'goner@example.com', 'deleted' => true]],
			'tsumego' => [
				'sgf' => '(;FF[4]GM[1]SZ[19]ST[2]AB[dd]AW[dc];B[cd];W[cc]C[+])',
				'set_order' => 1,
				'status' => 'S']]);

		$uploader = $context->otherUsers[0];
		$tsumegoId = $context->tsumegos[0]['id'];
		Util::execute('UPDATE sgf SET user_id = ? WHERE tsumego_id = ?', [$uploader['id'], $tsumegoId]);

		$this->get('/sgfs/view/' . $tsumegoId . '?user=' . $uploader['id']);
		$html = preg_replace('/\s+/', ' ', $this->view);

		$this->assertStringContainsString('Upload History of ' . UserTable::DELETED_NAME, $html);
		$this->assertStringNotContainsString($uploader['display_name'], $html);
		$this->assertStringNotContainsString(md5('goner@example.com'), $html);
	}

	//An automatic version has no user: the history says it was generated, offers no link to a user's
	//uploads and no delete, and a delete asked for anyway keeps it
	public function testAnAutomaticVersionIsAutomaticallyGeneratedAndNobodysToDelete()
	{
		$context = new ContextPreparator([
			'user' => ['name' => 'viewer', 'admin' => true],
			'tsumego' => ['set_order' => 1, 'status' => 'S', 'sgf' => '(;GM[1]FF[4]SZ[19]C[automatic])']]);
		$tsumegoID = (int) $context->tsumegos[0]['id'];
		$automaticID = (int) $context->tsumegos[0]['sgfs'][0]['id'];
		Util::execute('UPDATE sgf SET user_id = NULL WHERE id = ?', [$automaticID]);
		$ownID = SgfTable::upload('(;GM[1]FF[4]SZ[19]C[own];B[aa])', $tsumegoID, Auth::getUserID(), true)->id;

		$this->get('/tsumegos/history/' . $context->setConnections[0]['id']);
		preg_match('~<tr id="' . $automaticID . '">.*?</tr>~s', $this->view, $automaticRow);
		preg_match('~<tr id="' . $ownID . '">.*?</tr>~s', $this->view, $ownRow);
		$this->assertStringContainsString('automatically generated', $automaticRow[0]);
		$this->assertStringNotContainsString('?user=', $automaticRow[0]);
		$this->assertStringNotContainsString('data-delete=', $automaticRow[0]);
		$this->assertStringContainsString('?user=' . Auth::getUserID(), $ownRow[0]);
		$this->assertStringContainsString('data-delete="' . $ownID . '"', $ownRow[0]);

		$this->get('/sgfs/view/' . $tsumegoID . '?delete=' . $automaticID);
		$this->assertTrue($this->fetchTable('Sgf')->exists(['id' => $automaticID]));
	}

	//The versions of a problem are on its history page, the old address leads there
	public function testTheOldUploadHistoryLeadsToTheHistoryOfTheProblem(): void
	{
		$context = new ContextPreparator([
			'user' => ['name' => 'viewer', 'admin' => true],
			'tsumego' => ['set_order' => 1]]);

		$this->get('/sgfs/view/' . $context->tsumegos[0]['id']);

		$this->assertRedirect('/tsumegos/history/' . $context->setConnections[0]['id']);
	}

	//The versions are numbered among those of the problem that weren't rejected, newest the highest, and a
	//proposal is compared with the accepted version before it.
	public function testVersionsAreNumberedAmongTheOnesNotRejected(): void
	{
		$context = new ContextPreparator([
			'user' => ['name' => 'viewer', 'admin' => true],
			'tsumego' => ['set_order' => 4, 'sgfs' => [
				'(;GM[1]FF[4]SZ[19]C[one])',
				['data' => '(;GM[1]FF[4]SZ[19]C[rejected])', 'sgf_status_id' => SgfTable::STATUS_REJECTED],
				'(;GM[1]FF[4]SZ[19]C[two])',
				['data' => '(;GM[1]FF[4]SZ[19]C[proposed])', 'sgf_status_id' => SgfTable::STATUS_PROPOSED]]]]);
		$sgfIDs = array_map(fn($sgf) => (int) $sgf['id'], $context->tsumegos[0]['sgfs']);

		$this->get('/tsumegos/history/' . $context->setConnections[0]['id']);

		$versions = $this->viewVariable('versions');
		$this->assertSame([$sgfIDs[3], $sgfIDs[2], $sgfIDs[0]], array_map(fn($version) => (int) $version['id'], $versions));
		$this->assertSame([3, 2, 1], array_column($versions, 'version'));
		$this->assertSame([$sgfIDs[2], $sgfIDs[0], null], array_column($versions, 'diff'));
		$this->assertSame('test set  #4', $versions[0]['title']);
		$this->assertSame(4, $versions[0]['num']);
	}

	//Uploads of different problems interleave in the lists, the diff has to compare
	//with the previous version of the same problem, not with the row below.
	public function testUploadListsDiffAgainstThePreviousVersionOfTheSameProblem()
	{
		$context = new ContextPreparator([
			'user' => ['name' => 'viewer', 'admin' => true],
			'tsumego' => ['set_order' => 1, 'status' => 'S', 'sgf' => '(;GM[1]FF[4]SZ[19]C[A1])'],
			'tsumegos' => [['set_order' => 2, 'status' => 'S', 'sgf' => '(;GM[1]FF[4]SZ[19]C[B1])']]]);
		$problemA = $context->tsumegos[0];
		$problemB = $context->tsumegos[1];
		$a1 = (int) $problemA['sgfs'][0]['id'];
		$b1 = (int) $problemB['sgfs'][0]['id'];
		$a2 = SgfTable::upload('(;GM[1]FF[4]SZ[19]C[A2];B[aa])', $problemA['id'], Auth::getUserID(), true)->id;
		Util::execute('UPDATE sgf SET created = ? WHERE id = ?', ['2026-01-01 10:00:00', $a1]);
		Util::execute('UPDATE sgf SET created = ? WHERE id = ?', ['2026-01-01 11:00:00', $b1]);
		Util::execute('UPDATE sgf SET created = ? WHERE id = ?', ['2026-01-01 12:00:00', $a2]);

		// all uploads: A2, B1, A1
		$this->get('/admin/sgf-changes?show=all');
		$uploads = $this->view;
		$this->assertStringContainsString('id="compare-' . $a2 . '" href="/editor?sgfID=' . $a2 . '&diffID=' . $a1 . '"', $uploads);
		$this->assertStringNotContainsString('id="compare-' . $b1 . '"', $uploads);
		$this->assertStringNotContainsString('id="compare-' . $a1 . '"', $uploads);

		// uploads of one user
		$this->get('/sgfs/view/' . $problemA['id'] . '?user=' . Auth::getUserID());
		$userUploads = $this->view;
		$this->assertStringContainsString('href="/editor?sgfID=' . $a2 . '&diffID=' . $a1 . '"', $userUploads);
		$this->assertStringNotContainsString('id="compare-' . $b1 . '"', $userUploads);

		// history of the problem
		$this->get('/tsumegos/history/' . $problemA['set-connections'][0]['id']);
		$history = $this->view;
		$this->assertStringContainsString('href="/editor?sgfID=' . $a2 . '&diffID=' . $a1 . '"', $history);
		$this->assertStringNotContainsString('id="compare-' . $a1 . '"', $history);
	}
}
