// Boundless Sky 45/100: an eternal life. The last B[bo] lets White take at a1 again (W[as]), which brings back the
// position after move 16, so the tree has a cycle through a virtual child.
const ETERNAL_LIFE_SGF = "(;SZ[19]" +
	"AB[br][cq][dp][cp][dn][cn][dm][bl][ck][dk][fj][fl][gn][hn][in][io][kn][hp][hq][hr][hs][gr][fr][fs][ir][jr][js]" +
	"AW[cr][bs][dq][eq][er][fq][gq][gp][go][fo][eo][ep][en][em][bn][cl][ho][ip][iq][kp][kq][kr][oq]PL[B]" +
	";B[es];W[bq];B[ar];W[bp];B[bo];W[co];B[do];W[ao];B[ds];W[dr];B[cs];W[co];B[bm];W[aq];B[bo];W[as]" +
	";B[br];W[co];B[ar];W[bs];B[bo])";

function loadEditor(sgf)
{
	let editor = besogo.makeEditor(19, 19, {});
	besogo.loadSgf(besogo.parseSgf(sgf), editor);
	return editor;
}

// Runs the method on an editor set up like the play page (autoplay, no review), with the timers of the editor
// (the autoplay, the required answers) queued instead of waited for: flush() runs them in order.
function withPlayEditor(root, method)
{
	let editor = besogo.makeEditor(19, 19, {});
	editor.loadRoot(root);
	editor.setAutoPlay(true);
	editor.setReviewMode(false);
	let results = [];
	let comments = [];
	let notices = [];
	editor.registerDisplayResult(result => results.push(result));
	editor.registerAddTimeForMovePlayed(() => {});
	editor.registerShowComment((comment, notice = "") => { comments.push(comment); notices.push(notice); });

	let originalSetTimeout = window.setTimeout;
	let originalRandom = Math.random;
	let originalIsMutable = window.isMutable;
	let queue = [];
	window.setTimeout = callback => queue.push(callback);
	Math.random = () => 0; // the autoplay picks the first reply
	window.isMutable = true;
	try
	{
		method(editor, () => { while (queue.length) queue.shift()(); }, results, comments, notices);
	}
	finally
	{
		window.setTimeout = originalSetTimeout;
		Math.random = originalRandom;
		window.isMutable = originalIsMutable;
	}
}

besogo.addTest("Editor", "LastNodeStopsWhereAnEternalLifeComesRound", function()
{
	let editor = loadEditor(ETERNAL_LIFE_SGF);
	editor.nextNode(-1);

	let last = editor.getCurrent();
	CHECK_EQUALS(last.moveNumber, 21);
	CHECK_EQUALS(last.virtualChildren.length, 1);
	CHECK_EQUALS(last.virtualChildren[0].target.moveNumber, 16);
});

besogo.addTest("Editor", "FirstNodeLeavesAnEternalLifeCycle", function()
{
	let editor = loadEditor(ETERNAL_LIFE_SGF);
	editor.nextNode(-1);
	let retake = editor.getCurrent().virtualChildren[0];
	editor.click(retake.move.x, retake.move.y, false, false);
	CHECK(editor.getCurrent() == retake.target);

	editor.prevNode(-1);
	CHECK(editor.getCurrent() == editor.getRoot());
});

besogo.addTest("Editor", "AutoplayWithoutAReplyItMayPickEndsTheLine", function()
{
	// The eternal life as a problem to kill, where the solver kills at the position the cycle comes back to instead
	let root = loadEditor(ETERNAL_LIFE_SGF).getRoot();
	root.goal = GOAL_KILL;
	let last = root;
	while (last.children.length)
		last = last.children[0];
	let comeBack = last.virtualChildren[0].target;
	let kill = comeBack.makeChild();
	kill.playMove(16, 4);
	kill.statusSource = besogo.makeStatusSimple(STATUS_DEAD);
	comeBack.registerChild(kill);

	// The status of the cycle was found while the position it comes back to was still being solved, so the only reply,
	// which takes back to that position, is better for the solver than the cycle
	CHECK(last.selectNonLocalChildIncludingVirtualWithNoBetterStatus(0) == null);

	let line = [];
	for (let node = last; node.parent; node = node.parent)
		line.unshift(node);
	withPlayEditor(root, function(editor, flush, results)
	{
		for (let node of line)
			if (node.move.color == root.firstMove)
			{
				editor.click(node.move.x, node.move.y, false, false);
				flush();
			}
		CHECK(editor.getCurrent() == last);
		CHECK_EQUALS(results.join(), "F");
	});
});

besogo.addTest("Editor", "ExploringPastTheEndKeepsTheVerdicts", function()
{
	let root = besogo.makeGameRoot();
	root.goal = GOAL_KILL;
	let reply = root.registerMove(1, 1).registerMove(1, 2);
	let killed = reply.makeChild();
	killed.playMove(1, 3);
	killed.statusSource = besogo.makeStatusSimple(STATUS_DEAD);
	reply.registerChild(killed);
	let wrongMove = root.makeChild();
	wrongMove.playMove(3, 3);
	wrongMove.statusSource = besogo.makeStatusSimple(STATUS_ALIVE);
	root.registerChild(wrongMove);

	withPlayEditor(root, function(editor, flush, results)
	{
		editor.click(1, 1, false, false);
		flush();
		editor.click(1, 3, false, false);
		CHECK_EQUALS(results.join(), "S");

		// the review after solving, where the solver plays on past the end of the line
		editor.setReviewMode(true);
		editor.click(5, 5, false, false);
		CHECK(editor.getCurrent().localEdit);
		editor.setReviewMode(false);

		editor.resetToStart();
		editor.click(3, 3, false, false);
		CHECK_EQUALS(results.join(), "S,F");
		editor.resetToStart();
		editor.click(1, 1, false, false);
		flush();
		editor.click(1, 3, false, false);
		CHECK_EQUALS(results.join(), "S,F,S");
	});
});

besogo.addTest("Editor", "RequiredAnswerVisitedElsewhereDoesntDropTheOthers", function()
{
	let root = besogo.makeGameRoot();
	let firstMove = root.registerMove(1, 1);
	let answers = [firstMove.registerMove(1, 2), firstMove.registerMove(2, 1), firstMove.registerMove(2, 2)];
	answers[0].registerMove(5, 5).setCorrectSource(true);
	answers[1].registerMove(6, 6).setCorrectSource(true);
	answers[2].registerMove(7, 7).setCorrectSource(true);

	withPlayEditor(root, function(editor, flush, results, comments)
	{
		editor.click(1, 1, false, false);
		flush();
		CHECK(editor.getCurrent() == answers[0]); // the other answers are required now

		answers[1].visited = true; // reached through a transposition
		editor.click(5, 5, false, false);
		flush();
		CHECK_EQUALS(results.length, 0);
		CHECK(editor.getCurrent() == answers[2]);
		CHECK(comments[comments.length - 1].startsWith("Correct, but what about this answer?"));

		editor.click(7, 7, false, false);
		flush();
		CHECK_EQUALS(results.join(), "S");
	});
});

besogo.addTest("Editor", "ExpandedSaveStopsWhereAnEternalLifeComesRound", function()
{
	let editor = loadEditor(ETERNAL_LIFE_SGF);
	let sgf = besogo.composeSgf(editor, true); // the virtual move back to move 16 went round until the stack overflowed

	CHECK_EQUALS(sgf.split(";").length - 1, 22); // the root and the 21 moves
});

besogo.addTest("Editor", "ResetCancelsTheWaitForTheNextRequiredAnswer", function()
{
	let root = besogo.makeGameRoot();
	let firstMove = root.registerMove(1, 1);
	let answers = [firstMove.registerMove(1, 2), firstMove.registerMove(2, 1)];
	answers[0].registerMove(5, 5).setCorrectSource(true);
	answers[1].registerMove(6, 6).setCorrectSource(true);

	withPlayEditor(root, function(editor, flush)
	{
		editor.click(1, 1, false, false);
		flush();
		editor.click(5, 5, false, false); // correct, the other answer is to come
		CHECK(editor.isPerformingAutoPlay());

		editor.resetToStart();
		editor.click(1, 1, false, false);
		// the cancelled wait used to end the wait for this reply, which then never came
		flush();
		CHECK(editor.getCurrent() == answers[0]);
	});
});

// G is written back as it was loaded, whatever its value, on the node it was on; a goal set in the editor replaces it
besogo.addTest("Editor", "SaveKeepsG", function()
{
	for (let goal of ["KILL", "LIVE", "tt"])
	{
		let editor = loadEditor("(;SZ[19]G[" + goal + "]AB[bb](;B[aa];W[ba];B[ca]S[DEAD])(;B[ba]S[DEAD]))");
		let sgf = besogo.composeSgf(editor);
		CHECK(sgf.includes("G[" + goal + "]"));
		CHECK_EQUALS(sgf.split("G[").length - 1, 1); // the children inherit the goal, but don't write it
	}
	let editor = loadEditor("(;SZ[19]AB[bb];B[aa]G[custom];W[ba];B[ca]C[+])");
	CHECK(besogo.composeSgf(editor).includes("G[custom]"));
	CHECK_EQUALS(besogo.composeSgf(editor).split("G[").length - 1, 1);

	editor = loadEditor("(;SZ[19]G[tt]AB[bb];B[aa]S[DEAD])");
	editor.getRoot().setGoal(GOAL_LIVE);
	let sgf = besogo.composeSgf(editor);
	CHECK(sgf.includes("G[LIVE]"));
	CHECK_EQUALS(sgf.split("G[").length - 1, 1);
	CHECK(!sgf.includes("G[tt]"));
});

// SKD (superko means dead) doesn't touch the goal of the root
besogo.addTest("Editor", "SuperkoMeansDeadKeepsTheGoal", function()
{
	let editor = loadEditor("(;SZ[19]G[KILL]SKD[]AB[bb];B[aa]S[DEAD])");
	CHECK_EQUALS(editor.getRoot().goal, GOAL_KILL);
	CHECK(besogo.composeSgf(editor).includes("G[KILL]"));
});

// A status on a node whose position goes on only by a transposition is set aside by besogo, which shows the status of
// the position it transposes into, but a save writes it back as it was (sgf 22630 and 22656 of the site lost it)
besogo.addTest("Editor", "SaveKeepsAStatusSetAsideByATransposition", function()
{
	let editor = loadEditor("(;SZ[19]G[KILL]AB[jj](;B[qq];W[rr]S[ALIVE])(;B[ss];W[rr];B[qq]S[DEAD]))");
	let sgf = besogo.composeSgf(editor);
	CHECK(sgf.includes("W[rr]\nS[ALIVE]"));
	CHECK(sgf.includes("S[DEAD]"));
});

// A status is saved as it was written while it reads the same, a text besogo reads otherwise too (old saves wrote
// "KO " for "KO+"); one besogo can't read ("A 2KO " for "A+2KO+", S[undefined]) is left out, never written as
// "undefined"; one set in the editor is written as besogo writes it
besogo.addTest("Editor", "SaveKeepsTheStatusAsWritten", function()
{
	let editor = loadEditor("(;SZ[19]G[KILL]AB[bb](;B[aa];W[ba]S[KO ])(;B[ba];W[aa]S[A 2KO ])(;B[ca];W[aa]S[undefined]))");
	let sgf = besogo.composeSgf(editor);
	CHECK(sgf.includes("S[KO ]"));
	CHECK(!sgf.includes("A 2KO"));
	CHECK(!sgf.includes("undefined"));
	let end = editor.getRoot().children[0].children[0];
	end.setStatusSource(besogo.loadStatusFromString("DEAD"));
	CHECK(besogo.composeSgf(editor).includes("S[DEAD]"));
});

besogo.addTest("Editor", "ReviewCancelsTheOpponentsPendingReply", function()
{
	let root = besogo.makeGameRoot();
	root.goal = GOAL_KILL;
	let move = root.registerMove(1, 1);
	let killed = move.registerMove(1, 2);
	killed.statusSource = besogo.makeStatusSimple(STATUS_DEAD);

	withPlayEditor(root, function(editor, flush)
	{
		editor.click(1, 1, false, false);
		CHECK(editor.isPerformingAutoPlay());
		editor.setReviewMode(true);
		flush();
		CHECK(editor.getCurrent() == move);
		CHECK(!editor.isPerformingAutoPlay());
	});
});

besogo.addTest("Editor", "TheEndOfALinePlaysOneSound", function()
{
	let root = besogo.makeGameRoot();
	root.goal = GOAL_KILL;
	let killed = root.registerMove(1, 1).registerMove(1, 2);
	killed.statusSource = besogo.makeStatusSimple(STATUS_DEAD);

	let originalPlay = besogo.stoneSound.play;
	let originalEmbedded = besogo.isEmbedded;
	let originalSoundsEnabled = window.soundsEnabled;
	let sounds = 0;
	besogo.stoneSound.play = () => sounds++;
	besogo.isEmbedded = true;
	window.soundsEnabled = true;
	try
	{
		withPlayEditor(root, function(editor, flush)
		{
			editor.click(1, 1, false, false);
			CHECK_EQUALS(sounds, 1);
			flush(); // the opponent's reply, which ends the line
			CHECK(editor.getCurrent() == killed);
			CHECK_EQUALS(sounds, 2);
		});
	}
	finally
	{
		besogo.stoneSound.play = originalPlay;
		besogo.isEmbedded = originalEmbedded;
		window.soundsEnabled = originalSoundsEnabled;
		besogo.soundsEnabled = false;
	}
});

// A tenuki leaves no stone on the board, so the row of the messages is told who played it
besogo.addTest("Editor", "TheOpponentsTenukiIsNoticed", function()
{
	let root = loadEditor("(;SZ[19]AB[dd]AW[bb];B[aa];W[];B[ba]C[+])").getRoot();
	withPlayEditor(root, function(editor, flush, results, comments, notices)
	{
		editor.click(1, 1, false, false);
		CHECK_EQUALS(notices[notices.length - 1], "");
		flush(); // White's reply is the tenuki
		CHECK_EQUALS(editor.getCurrent().move.x, 0);
		CHECK_EQUALS(notices[notices.length - 1], "White plays elsewhere (tenuki).");
		editor.click(2, 1, false, false);
		CHECK_EQUALS(notices[notices.length - 1], "");
	});
});

// White takes the ko at b2, capturing c2: Black clicking c2 at once is refused, and the row is told why
besogo.addTest("Editor", "TakingBackAKoAtOnceIsExplained", function()
{
	let root = loadEditor("(;SZ[19]AB[ba][ab][bc][cb]AW[ca][db][cc];B[ee];W[bb];B[ff]C[+])").getRoot();
	let originalEmbedded = besogo.isEmbedded;
	besogo.isEmbedded = true;
	try
	{
		withPlayEditor(root, function(editor, flush, results, comments, notices)
		{
			editor.click(5, 5, false, false);
			flush(); // White takes the ko
			let koTaken = editor.getCurrent();
			CHECK_EQUALS(koTaken.move.x, 2);
			CHECK_EQUALS(koTaken.move.y, 2);
			editor.click(3, 2, false, false);
			CHECK(editor.getCurrent() == koTaken);
			CHECK_EQUALS(notices[notices.length - 1], "Ko: you can't take back right away. Make a ko threat first.");
			CHECK_EQUALS(results.length, 0);
		});
	}
	finally
	{
		besogo.isEmbedded = originalEmbedded;
		besogo.soundsEnabled = false;
	}
});

// TH[] marks a pass as an abstract ko threat: it survives a load and a save, and a tenuki next to it under the same
// node is another move, not a transposition to prune
besogo.addTest("Editor", "AThreatAndATenukiStaySiblings", function()
{
	let editor = loadEditor("(;SZ[19]AB[dd]AW[bb];B[aa](;W[]C[tenuki])(;W[]TH[]C[threat]))");
	let move = editor.getRoot().children[0];
	CHECK_EQUALS(move.children.length, 2);
	CHECK(!move.children[0].isThreat());
	CHECK(move.children[1].isThreat());
	let sgf = besogo.composeSgf(editor);
	CHECK(sgf.includes("W[]TH[]"));
	CHECK_EQUALS(sgf.split("TH[]").length, 2); // only on the threat
});

// A click off the board is a tenuki: it doesn't play the ko threat that is a pass too
besogo.addTest("Editor", "TenukiIsNotTheKoThreat", function()
{
	let root = loadEditor("(;SZ[19]AB[dd]AW[bb];B[aa];W[ab];B[]TH[];W[];B[ba]C[+])").getRoot();
	withPlayEditor(root, function(editor, flush)
	{
		editor.click(1, 1, false, false);
		flush(); // White's reply
		let reply = editor.getCurrent();
		editor.click(0, 0, false, false); // a tenuki, which the problem doesn't have: its pass is a threat
		CHECK(editor.getCurrent() != reply.children[0]);
		CHECK(editor.getCurrent().localEdit);
	});
});

// The row says which of the two passes the opponent played
besogo.addTest("Editor", "TheOpponentsKoThreatIsNoticed", function()
{
	let root = loadEditor("(;SZ[19]AB[dd]AW[bb];B[aa];W[]TH[];B[ba]C[+])").getRoot();
	withPlayEditor(root, function(editor, flush, results, comments, notices)
	{
		editor.click(1, 1, false, false);
		flush(); // White's reply is the threat
		CHECK(editor.getCurrent().isThreat());
		CHECK_EQUALS(notices[notices.length - 1], "White makes a ko threat elsewhere.");
	});
});

// White takes the ko; Black makes a ko threat, White answers it, and Black may take the ko back (the move before is a
// pass), which solves the problem
besogo.addTest("Editor", "AKoThreatLetsTheKoBeTakenBack", function()
{
	let root = loadEditor("(;SZ[19]AB[ba][ab][bc][cb]AW[ca][db][cc];B[ee];W[bb];B[]TH[];W[];B[cb]C[+])").getRoot();
	withPlayEditor(root, function(editor, flush, results)
	{
		editor.click(5, 5, false, false);
		flush(); // White takes the ko
		editor.playThreat();
		CHECK(editor.getCurrent().isThreat());
		CHECK(!editor.getCurrent().localEdit);
		flush(); // White answers
		CHECK_EQUALS(editor.getCurrent().move.x, 0);
		editor.click(3, 2, false, false); // the ko taken back
		CHECK_EQUALS(editor.getCurrent().move.x, 3);
		CHECK_EQUALS(results[results.length - 1], "S");
	});
});

// A ko threat the problem doesn't have is wrong like any other move, and a tenuki there is not the threat either
besogo.addTest("Editor", "AKoThreatTheProblemDoesntHaveIsWrong", function()
{
	let root = loadEditor("(;SZ[19]AB[ba][ab][bc][cb]AW[ca][db][cc];B[ee];W[bb];B[];W[ff];B[cb]C[+])").getRoot();
	let originalEmbedded = besogo.isEmbedded;
	besogo.isEmbedded = true; // the play page, where a move the problem doesn't have ends the try
	try
	{
		withPlayEditor(root, function(editor, flush, results)
		{
			editor.click(5, 5, false, false);
			flush();
			editor.playThreat();
			CHECK(editor.getCurrent().isThreat());
			CHECK(editor.getCurrent().localEdit);
			CHECK_EQUALS(results[results.length - 1], "F");
		});
	}
	finally
	{
		besogo.isEmbedded = originalEmbedded;
		besogo.soundsEnabled = false;
	}
});

// The board editor makes a threat as the author's own move, and saves it
besogo.addTest("Editor", "TheBoardEditorMakesAKoThreat", function()
{
	let editor = loadEditor("(;SZ[19]AB[dd]AW[bb];B[aa])");
	editor.setFullEditor(true);
	editor.setCurrent(editor.getRoot().children[0]);
	editor.playThreat();
	CHECK(editor.getCurrent().isThreat());
	CHECK(besogo.composeSgf(editor).includes("W[]TH[]"));
});

// A real super ko: the eternal life comes round without a tenuki, so its line stays linked back and is alive in super ko
besogo.addTest("Editor", "ACycleWithoutATenukiIsASuperKo", function()
{
	let editor = loadEditor(ETERNAL_LIFE_SGF.replace("(;SZ[19]", "(;SZ[19]G[KILL]"));
	CHECK_EQUALS(editor.getRoot().status.blackFirst.type, STATUS_ALIVE_IN_SUPER_KO);
	editor.nextNode(-1);
	CHECK_EQUALS(editor.getCurrent().virtualChildren.length, 1);
});

// Problem 4581: Black takes two stones at c4, White plays back at c2 and Black plays elsewhere. White taking at c3
// brings back the position after move 4, but Black gave the ko up by the tenuki, so the line isn't linked back and the
// status comes from its own end
const TENUKI_AFTER_KO_SGF = "(;SZ[19]G[LIVE]AB[ac][bb][bc][cd][dc][ea][eb][ec]" +
	"AW[ab][ad][bd][be][ce][da][dd][ed][fa][fb][fc][fd];B[ca];W[cb];B[db];W[cc];B[cd];W[cb];B[];W[]S[ALIVE])";

besogo.addTest("Editor", "ACycleThroughATenukiIsNoSuperKo", function()
{
	let editor = loadEditor(TENUKI_AFTER_KO_SGF);
	CHECK_EQUALS(editor.getRoot().status.blackFirst.type, STATUS_ALIVE);
	for (let node = editor.getRoot(); node; node = node.children[0])
	{
		CHECK_EQUALS(node.virtualChildren.length, 0);
		CHECK(!node.status.isSuperKo());
	}
});

// The same with the colours swapped: White takes, Black plays back and White plays elsewhere
besogo.addTest("Editor", "ACycleThroughTheOpponentsTenukiIsNoSuperKo", function()
{
	let editor = loadEditor("(;SZ[19]G[KILL]AW[ac][bb][bc][cd][dc][ea][eb][ec]" +
		"AB[ab][ad][bd][be][ce][da][dd][ed][fa][fb][fc][fd];W[ca];B[cb];W[db];B[cc];W[cd];B[cb];W[];B[]S[DEAD])");
	CHECK_EQUALS(editor.getRoot().status.blackFirst.type, STATUS_DEAD);
	for (let node = editor.getRoot(); node; node = node.children[0])
		CHECK_EQUALS(node.virtualChildren.length, 0);
});

// Playing on in the editor past the tenuki doesn't link back either: White's c3 is the position after move 4 again
besogo.addTest("Editor", "PlayingOnAfterATenukiDoesntCloseTheCycle", function()
{
	let editor = loadEditor(TENUKI_AFTER_KO_SGF.replace(";W[]S[ALIVE]", ""));
	editor.nextNode(-1);
	CHECK(editor.getCurrent().isPass());
	editor.click(3, 3, false);
	let retaken = editor.getCurrent();
	CHECK_EQUALS(retaken.moveNumber, 8);
	CHECK_EQUALS(retaken.virtualChildren.length, 0);
	CHECK(!editor.getRoot().status.isSuperKo());
});

// A cycle the status recursion meets through another line still counts as no super ko when it has a tenuki in it: White
// at b2 could go back to the start, but Black played elsewhere on the way, so only the alive end counts
besogo.addTest("Editor", "AStatusCycleThroughATenukiIsIgnored", function()
{
	let root = besogo.makeGameRoot();
	root.goal = GOAL_LIVE;
	let tenuki = root.registerMove(1, 1).registerMove(0, 0);
	let opponentsTurn = tenuki.registerMove(5, 5);
	opponentsTurn.registerMove(6, 6).setStatusSource(besogo.makeStatusSimple(STATUS_ALIVE));
	opponentsTurn.virtualChildren.push({target: root, move: {x: 2, y: 2, color: WHITE, captures: 0}});
	root.virtualParents.push(opponentsTurn);
	besogo.updateCorrectValues(root);
	CHECK_EQUALS(root.status.blackFirst.type, STATUS_ALIVE);
	CHECK_EQUALS(opponentsTurn.status.blackFirst.type, STATUS_ALIVE);

	// without the tenuki the same cycle is a super ko
	let other = besogo.makeGameRoot();
	other.goal = GOAL_LIVE;
	let opponentsMove = other.registerMove(1, 1).registerMove(2, 3).registerMove(5, 5);
	opponentsMove.registerMove(6, 6).setStatusSource(besogo.makeStatusSimple(STATUS_ALIVE));
	opponentsMove.virtualChildren.push({target: other, move: {x: 2, y: 2, color: WHITE, captures: 0}});
	other.virtualParents.push(opponentsMove);
	besogo.updateCorrectValues(other);
	CHECK_EQUALS(other.status.blackFirst.type, STATUS_ALIVE_IN_SUPER_KO);
});
