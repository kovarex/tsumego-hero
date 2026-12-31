<?php

namespace App\Controller;

use Cake\Http\Exception\NotFoundException;
use App\Attribute\HttpGet;
use App\Model\Table\SetConnectionTable;
use App\Utility\Auth;
use App\Utility\SgfVersions;

class SgfsController extends AppController
{
	//The versions a player uploaded, with ?user=. The versions of the problem itself are on its history page
	//(TsumegosController::history()), where the address without a player leads.
	#[HttpGet]
	public function view(int $id): mixed
	{
		$this->Authorization->authorize('Sgf');

		if ($this->query('delete') !== null)
		{
			$sgfTable = $this->fetchTable('Sgf');
			$sDel = $sgfTable->find()->select(['id', 'user_id'])->where(['id' => $this->query('delete')])->first();
			// an automatic version (no user) is nobody's to delete
			if ($sDel && $sDel->user_id !== null && $sDel->user_id === Auth::getUserID())
				$sgfTable->deleteOrFail($sDel);
		}

		if (!$this->fetchTable('Tsumego')->exists(['id' => $id]))
			throw new NotFoundException('Tsumego not found');
		$displaySetConnection = SetConnectionTable::findDisplaySetConnection($id);
		if (!$displaySetConnection)
			throw new NotFoundException('Tsumego not found in any set');
		$historyLink = '/tsumegos/history/' . $displaySetConnection->id;
		if ($this->query('user') === null)
			return $this->redirect($historyLink);

		$versions = SgfVersions::ofUser((int) $this->query('user'));
		// the author, as the last version names them
		$author = empty($versions) ? '' : end($versions)['user'];
		$this->set('_page', 'play');
		$this->set('_title', 'Upload History of ' . $author);
		$this->set('author', $author);
		$this->set('versions', $versions);
		$this->set('id', $id);
		$this->set('historyLink', $historyLink);
		return null;
	}
}
