const BLACK = -1;
const WHITE = 1;
const EMPTY = 0;

const CORRECT_EMPTY = 0;
const CORRECT_GOOD = 1;
const CORRECT_BAD = 2;
const CORRECT_UNDEFINED = 3;

besogo.makeGameRoot = function(sizeX = 19, sizeY = 19)
{
  var root = { // Inherited attributes of root node
          blackCaps: 0,
          whiteCaps: 0,
          moveNumber: 0
      };

  // Initializes non-inherited attributes
  function initNode(node, parent)
  {
    node.parent = parent;
    node.board = makeBoard(parent);
    node.children = [];
    node.virtualChildren = [];

    node.move = null;
    node.setupStones = [];
    node.virtualParents = [];
    node.markup = [];
    node.comment = ''; // Comment on this node
    node.hash = parent ? parent.hash : 1; // follows the stones placed until it is used, see setStone
    node.hashUsed = false;
    node.correctSource = false;
    node.correct = CORRECT_EMPTY;
    node.superkoMeansDead = false;
    node.cameFrom = null;
    node.statusSource = null;
    node.statusSetAside = null; // the status written on a node that goes on only by a transposition, see clearCorrectValues
    node.statusText = null; // S as it was loaded, see saveSgf
    node.statusTextReads = null;
    node.status = null;
    node.visited = false; // player already was in this position while solving
	node.visitedInRecursion = false; // internal bool for recursive algorithm
    node.localEdit = false;
    node.diffInfo = null; // own, so a child does not show the changes of its parent in a diff
    node.threat = false; // TH[]: the pass of this node is an abstract ko threat elsewhere, see isThreat
  }

  // The whole board, the color of each point by its index (see fromXY): a copy of the parent's board or the empty board
  // of the root. A board of just the points changed over the parent's had to look most stones up through the boards of
  // all the ancestors, which made loading a deep problem slow.
  function makeBoard(parent)
  {
    return parent ? parent.board.slice() : new Array(sizeX * sizeY).fill(EMPTY);
  }

  initNode(root, null); // Initialize root node with null parent
  root.relevantMoves = [];
  root.nodeHashTable = besogo.makeNodeHashTable();
  root.goal = GOAL_NONE;
  root.status = besogo.makeStatusSimple(STATUS_NONE);
  root.firstMove = BLACK;
  root.isDiff = false;

  root.playMove = function(x, y, color = false, allow = false)
  {
    if (!this.isMutable('move'))
      return false; // Move fails if node is immutable
    return this.playMoveWithoutMutableCheck(x, y, color, allow);
  }

  // Plays a move, returns true if successful
  // Set allow to truthy to allow overwrite, suicide and ko
  root.playMoveWithoutMutableCheck = function(x, y, color = false, allow = false)
  {
    var captures = 0, // Number of captures made by this move
        overwrite = false, // Flags whether move overwrites a stone
        prevMove; // Previous move for ko check

    if (!color) // Falsy color indicates auto-color
      color = this.nextMove();

    if (x < 1 || y < 1 || x > sizeX || y > sizeY)
    {
      // Register as pass move if out of bounds
      this.move =
      {
        x: 0, y: 0, // Log pass as position (0, 0)
        color: color,
        captures: 0, // Pass never captures
        overwrite: false // Pass is never an overwrite
      };
      this.lastMove = color; // Store color of last move
      this.moveNumber++; // Increment move number
      return true; // Pass move successful
    }

    var previousColor = this.getStone(x, y);

    if (previousColor)  // Check for overwrite
    {
      if (!allow)
        return false; // Reject overwrite move if not allowed
      overwrite = true; // Otherwise, flag overwrite and proceed
    }

    var pending = []; // Initialize pending capture array
    var suicidePending = [];

    this.setStone(x, y, color); // Place the move stone

    // Check for captures of surrounding chains
    captureStones(this, x - 1, y, color, pending);
    captureStones(this, x + 1, y, color, pending);
    captureStones(this, x, y - 1, color, pending);
    captureStones(this, x, y + 1, color, pending);

    captures = pending.length; // Capture count

    prevMove = this.parent ? this.parent.move : null; // Previous move played
    if (!allow && prevMove && // If previous move exists, ...
        prevMove.color === -color && // was of the opposite color, ...
        prevMove.overwrite === false && // not an overwrite, ...
        prevMove.captures === 1 && // captured exactly one stone, and if ...
        captures === 1 && // this move captured exactly one stone at the location ...
        !this.getStone(prevMove.x, prevMove.y)) //of the previous move
    {
      this.setStone(x, y, previousColor);
      for (let i = 0; i < pending.length; ++i)
        this.setStone(pending[i].x, pending[i].y, -color);
      return false; // Reject ko move if not allowed
    }

    if (captures === 0)  // Check for suicide if nothing was captured
    {
      captureStones(this, x, y, -color, suicidePending); // Invert color for suicide check
      captures = -suicidePending.length; // Count suicide as negative captures
      if (captures < 0 && !allow)
      {
        this.setStone(x, y, previousColor);
        for (let i = 0; i < pending.length; ++i)
          this.setStone(pending[i].x, pending[i].y, -color);
        for (let i = 0; i < suicidePending.length; ++i)
          this.setStone(suicidePending[i].x, suicidePending[i].y, color);
        return false; // Reject suicidal move if not allowed
      }
    }

    if (color * captures < 0) // Capture by black or suicide by white
      this.blackCaps += Math.abs(captures); // Tally captures for black
    else // Capture by white or suicide by black
      this.whiteCaps += Math.abs(captures); // Tally captures for white

    // Log the move
    this.move =
    {
      x: x, y: y,
      color: color,
      captures: captures,
      overwrite: overwrite
    };
    this.lastMove = color; // Store color of last move
    this.moveNumber++; // Increment move number
    return true;
  };

  // Check for and perform capture of opposite color chain at (x, y)
  function captureStones(board, x, y, color, captures)
  {
    var pending = [];

    // Captured chain found
    if (!recursiveCapture(board, x, y, color, pending))
      for (let i = 0; i < pending.length; i++)  // Remove captured stones
      {
        board.setStone(pending[i].x, pending[i].y, EMPTY);
        captures.push(pending[i]);
      }
  }

  // Recursively builds a chain of pending captures starting from (x, y)
  // Stops and returns true if chain has liberties
  function recursiveCapture(board, x, y, color, pending)
  {
    if (x < 1 || y < 1 || x > sizeX || y > sizeY)
      return false; // Stop if out of bounds
    if (board.getStone(x, y) === color)
      return false; // Stop if other color found
    if (!board.getStone(x, y))
      return true; // Stop and signal that liberty was found
    for (let i = 0; i < pending.length; i++)
      if (pending[i].x === x && pending[i].y === y)
        return false; // Stop if already in pending captures

    pending.push({ x: x, y: y }); // Add new stone into chain of pending captures

    // Recursively check for liberties and expand chain
    if (recursiveCapture(board, x - 1, y, color, pending) ||
        recursiveCapture(board, x + 1, y, color, pending) ||
        recursiveCapture(board, x, y - 1, color, pending) ||
        recursiveCapture(board, x, y + 1, color, pending))
      return true; // Stop and signal liberty found in subchain
    return false; // Otherwise, no liberties found
  }

  // Get next to move
  root.nextMove = function()
  {
    if (this.lastMove) // If a move has been played
      return -this.lastMove; // Then next is opposite of last move
    else
      return this.getRoot().firstMove; // otherwise, black plays first
  };

  root.nextIsBlack = function() { return this.nextMove() == BLACK; }

  // Places a setup stone, returns true if successful
  root.placeSetup = function(x, y, color)
  {
    let prevColor = (this.parent && this.parent.getStone(x, y)) || EMPTY;

    if (x < 1 || y < 1 || x > sizeX || y > sizeY)
      return false; // Do not allow out of bounds setup
    if (!this.isMutable('setup') || this.getStone(x, y) === color)
      // Prevent setup changes in immutable node or quit early if no change
      return false;

    let replacedColor = this.getStone(x, y);
    this.setStone(x, y, color); // Place the setup stone
    this.setupStones[this.fromXY(x, y)] = color - prevColor; // Record the necessary change
    this.placeStoneBelow(x, y, replacedColor, color);
    return true;
  };

  // The nodes below have boards of their own, so the stone goes on to the ones which don't change the point themselves
  // (by their move, a capture or a setup stone)
  root.placeStoneBelow = function(x, y, replacedColor, color)
  {
    for (let i = 0; i < this.children.length; ++i)
      if (this.children[i].getStone(x, y) === replacedColor)
      {
        this.children[i].setStone(x, y, color);
        this.children[i].placeStoneBelow(x, y, replacedColor, color);
      }
  };

  // Adds markup, returns true if successful
  root.addMarkup = function(x, y, mark)
  {
    if (x < 1 || y < 1 || x > sizeX || y > sizeY)
      return false; // Do not allow out of bounds markup
    if (this.getMarkup(x, y) === mark) // Quit early if no change to make
      return false;
    this.markup[this.fromXY(x, y)] = mark;
    return true;
  };

  root.getStone = function(x, y)
  {
    if (x < 1 || y < 1 || x > sizeX || y > sizeY)
      return EMPTY;
    return this.board[(x - 1) * sizeY + (y - 1)];
  };

  root.setStone = function(x, y, color)
  {
    let index = (x - 1) * sizeY + (y - 1);
    // The node hash table files a node under its hash, so once used, the hash stays as it was (a stone placed by the
    // editor into a position with moves below changes their boards, not their hashes, as before)
    if (!this.hashUsed)
      this.hash += pointHashes[index] * (color - this.board[index]);
    this.board[index] = color;
  };

  // Gets the setup stone placed at (x, y), returns false if none
  root.getSetup = function(x, y)
  {
    if (!this.setupStones[this.fromXY(x, y)]) // No setup stone placed
      return false;
    else // Determine net effect of setup stone
      switch(this.getStone(x, y))
      {
        case EMPTY: return 'AE';
        case BLACK: return 'AB';
        case WHITE: return 'AW';
      }
  };

  // Gets the markup at (x, y)
  root.getMarkup = function(x, y)
  {
    return this.markup[this.fromXY(x, y)] || EMPTY;
  };

  // Determines the type of this node
  root.getType = function()
  {
    if (this.move) // Logged move implies move node
      return 'move';

    for (let i = 0; i < this.setupStones.length; i++)
      if (this.setupStones[i]) // Any setup stones implies setup node
        return 'setup';

    return 'empty'; // Otherwise, "empty" (neither move nor setup)
  };

  root.getCorrectColor = function()
  {
    if (this.localEdit)
      return 'blue';
    if (this.correct == CORRECT_GOOD)
	{
      if (besogo.light==='dark')
	    return '#0cee0c';
	  else
		return 'green';
	}
    if (this.correct == CORRECT_BAD)
      return 'red';
    if (this.correct == CORRECT_UNDEFINED)
      return 'grey';
    return 'pink';
  };

  // Checks if this node can be modified by a 'type' action
  root.isMutable = function(type)
  {
    // Can only add a move to an empty node with no children
    if (type === 'move' && this.getType() === 'empty' && this.children.length === 0)
      return true;

    // Can only add setup stones to a non-move node (children are allowed to be able to edit existing problem)
    if (type === 'setup' && this.getType() !== 'move')
      return true;
    return false;
  };

  // Gets siblings of this node
  root.getSiblings = function()
  {
    return (this.parent && this.parent.children) || [];
  };

  // Makes a child node of this node, but does NOT add it to children
  root.makeChild = function()
  {
    var child = Object.create(this); // Child inherits properties
    initNode(child, this); // Initialize other properties

    return child;
  };

  root.isAncestorOf = function(node)
  {
    for (let i = node.parent; i; i = i.parent)
      if (i == this)
        return true;
    return false;
  }

  //A tenuki is a move at (0, 0), see playMove
  root.isPass = function()
  {
    return !!this.move && this.move.x === 0 && this.move.y === 0;
  }

  //Whether a move of the line from the ancestor down to this node is a tenuki
  root.passedSince = function(ancestor)
  {
    for (let node = this; node && node != ancestor; node = node.parent)
      if (node.isPass())
        return true;
    return false;
  }

  root.registerMove = function(x, y)
  {
    let child = this.makeChild();
    if (!child.playMove(x, y))
      console.assert("Move couldn't be played");
    this.registerChild(child);
    return child;
  }

  root.registerChild = function(child)
  {
    this.addChild(child);
    child.registerInVirtualMoves();
    besogo.updateCorrectValues(this.getRoot());
  }

  // Adds a child to this node
  root.addChild = function(child)
  {
    this.children.push(child);
    // A local edit only explores the position, so the node keeps its status and correct value
    if (!child.localEdit)
    {
      this.statusSource = null;
      this.statusSetAside = null;
      this.correct = CORRECT_BAD;
      this.correctSource = false;
    }
    return child;
  };

  // Remove child node from this node, returning false if failed
  root.removeChild = function(child)
  {
    let i = this.children.indexOf(child);
    if (i == -1)
      return false;
    this.children.splice(i, 1);
    return true;
  };

  root.removeVirtualParent = function(virtualParent)
  {
    let i = this.virtualParents.indexOf(virtualParent);
    if (i == -1)
      return false;
    this.virtualParents.splice(i, 1);
    return true;
  };

  root.destroy = function(root = this.getRoot(), removeFromParent = true)
  {
    for (let i = 0; i < this.children.length; ++i)
      this.children[i].destroy(root, false);
    this.children = [];

    for (let i = 0; i < this.virtualParents.length; ++i)
      this.virtualParents[i].removeVirtualChild(this);
    this.virtualParents = [];

    for (let i = 0; i < this.virtualChildren.length; ++i)
      this.virtualChildren[i].target.removeVirtualParent(this);
    this.virtualChildren = [];
    root.nodeHashTable.erase(this);

    if (removeFromParent)
      this.parent.removeChild(this);
  };

  root.removeVirtualChild = function(child)
  {
    for (let i = 0; i < this.virtualChildren.length; ++i)
    {
      var node = this.virtualChildren[i];
      if (node.target == child)
      {
        this.virtualChildren.splice(i, 1);
        return true;
      }
    }
    return false;
  };

  root.getMoveToGetToVirtualChild = function(child)
  {
    for (let i = 0; i < this.virtualChildren.length; ++i)
      if (this.virtualChildren[i].target == child)
        return this.virtualChildren[i].move;
    return null;
  }

  // Raises child variation to a higher precedence
  root.promote = function(child)
  {
    var i = this.children.indexOf(child);
    if (i > 0) // Child exists and not already first
    {
      this.children[i] = this.children[i - 1];
      this.children[i - 1] = child;
      return true;
    }
    return false;
  };

  // Drops child variation to a lower precedence
  root.demote = function(child)
  {
    var i = this.children.indexOf(child);
    if (i !== -1 && i < this.children.length - 1) // Child exists and not already last
    {
      this.children[i] = this.children[i + 1];
      this.children[i + 1] = child;
      return true;
    }
    return false;
  };

  // Gets board size
  root.getSize = function() { return {x: sizeX, y: sizeY}; };

  // Convert (x, y) coordinates to linear index
  root.fromXY = function(x, y)
  {
    return (x - 1) * sizeY + (y - 1);
  }

  root.toXY = function(value)
  {
    var result = [];
    result.y = value % sizeY + 1;
    result.x = Math.floor(value/sizeY) + 1;
    return result;
  }

  root.getHash = function()
  {
    this.hashUsed = true;
    return this.hash;
  }

  function hashCode(str)
  {
    let hash = 0;
    for (let i = 0, len = str.length; i < len; i++)
    {
      let chr = str.charCodeAt(i);
      hash = (hash << 5) - hash + chr;
      hash |= 0; // Convert to 32bit integer
    }
    return hash;
  }

  // The string hash of a point spread over all the 32 bits (the finaliser of MurmurHash3). The string hash
  // of "x-y" grows linearly with x and y, so two positions whose stones differ by the same shift summed
  // to the same hash, and almost every lookup of a position ended in comparing two whole boards.
  function pointHash(key)
  {
    let hash = hashCode(key);
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35);
    hash ^= hash >>> 16;
    return hash;
  }

  // The hash of each point, by its index
  let pointHashes = [];
  for (let x = 1; x <= sizeX; ++x)
    for (let y = 1; y <= sizeY; ++y)
      pointHashes.push(pointHash(x + '-' + y));

  // The hash is a sum over the points of the board. A node starts with the hash of its parent and setStone adds each
  // change, so a move costs no sum over the whole board.
  root.updateHash = function()
  {
    this.hash = 1;
    for (let i = 0; i < this.board.length; ++i)
      this.hash += pointHashes[i] * this.board[i];
    return this.hash;
  }

  // Whether the boards have the same stones, a point emptied by a capture is EMPTY like a point never played
  function sameStones(a, b)
  {
    for (let i = 0; i < a.length; ++i)
      if (a[i] != b[i])
        return false;
    return true;
  }

  root.getForbiddenMoveBecauseOfKo = function()
  {
    if (!this.move)
      return null;
    if (this.move.captures != 1)
      return null;
    let whiteSurrounds = 0;
    let emptySpace = null;
    if (this.move.x > 1)
    {
      let stone = this.getStone(this.move.x - 1, this.move.y);
      if (stone == -this.move.color)
        ++whiteSurrounds;
      else if (stone == 0)
        emptySpace = {x: this.move.x - 1, y: this.move.y};
    }
    else
      ++whiteSurrounds;

    if (this.move.x < sizeX)
    {
      let stone = this.getStone(this.move.x + 1, this.move.y);
      if (stone == -this.move.color)
        ++whiteSurrounds;
      else if (stone == 0)
        emptySpace = {x: this.move.x + 1, y: this.move.y};
    }
    else
      ++whiteSurrounds;

    if (this.move.y > 1)
    {
      let stone = this.getStone(this.move.x, this.move.y - 1);
      if (stone == -this.move.color)
        ++whiteSurrounds;
      else if (stone == 0)
        emptySpace = {x: this.move.x, y: this.move.y - 1};
    }
    else
      ++whiteSurrounds;

    if (this.move.y < sizeY)
    {
      let stone = this.getStone(this.move.x, this.move.y + 1);
      if (stone == -this.move.color)
        ++whiteSurrounds;
      else if (stone == 0)
        emptySpace = {x: this.move.x, y: this.move.y + 1};
    }
    else
      ++whiteSurrounds;

    if (whiteSurrounds != 3)
      return null;
    return emptySpace;
  }

  root.hasSameKoStateAs = function(other)
  {
    let thisKo = this.getForbiddenMoveBecauseOfKo(this.move);
    let otherKo = other.getForbiddenMoveBecauseOfKo(other.move);
    if (!thisKo && !otherKo)
      return true;
    if (!thisKo && otherKo)
      return false;
    if (thisKo && !otherKo)
      return false;
    return thisKo.x == otherKo.x && thisKo.y == otherKo.y;
  }

  // Whether the move of this node is an abstract ko threat elsewhere: a pass marked TH[], which the opponent answers
  // with a pass or ignores with a move on the board
  root.isThreat = function()
  {
    return this.threat && this.move !== null && this.move.x === 0 && this.move.y === 0;
  }

  // How far Black is ahead on the rest of the board: Black's moves elsewhere (every pass: a tenuki, a ko threat or
  // the answer to one) minus White's. A threat and its answer cancel out, a threat that was ignored counts for the
  // side that made it. It is counted from the line, so a transformation that swaps the colours swaps it too.
  root.movesElsewhereBalance = function()
  {
    let balance = 0;
    for (let node = this; node; node = node.parent)
      if (node.move && node.move.x === 0 && node.move.y === 0)
        balance += node.move.color == BLACK ? 1 : -1;
    return balance;
  }

  // The same stones, side to move and ko are not yet the same position: the moves elsewhere differ when the balance
  // differs, and a threat waiting for its answer is not the tenuki the stones would show either
  root.samePositionAs = function(other)
  {
    if (this.nextIsBlack() != other.nextIsBlack())
      return false;
    if (!sameStones(this.board, other.board))
      return false;
    if (!this.hasSameKoStateAs(other))
      return false;
    if (this.isThreat() != other.isThreat())
      return false;
    return this.movesElsewhereBalance() == other.movesElsewhereBalance();
  }

  root.treeSize = function()
  {
    var result = 1;
    for (let i = 0; i < this.children.length; ++i)
      result += this.children[i].treeSize();
    return result;
  }

  root.getRoot = function()
  {
    let i = this;
    while (i.parent)
      i = i.parent;
    return i;
  }

  root.registerInVirtualMoves = function()
  {
    if (typeof this.move === "object")
    {
      let myRoot = this.getRoot();
      let index = this.fromXY(this.move.x, this.move.y);
      myRoot.relevantMoves[index] = true;
      besogo.addVirtualChildren(myRoot, this);
    }
  }

  root.setCorrectSource = function(value, editor = null)
  {
    if (value === this.correctSource)
      return;
    if (this.children.length > 0 || this.virtualChildren.length > 0)
      return;
    this.correctSource = value;
    besogo.updateCorrectValues(this.getRoot());
	if (editor)
      editor.notifyListeners({ treeChange: true, navChange: true, stoneChange: true });
  }

  root.checkTsumegoHeroCompatibility = function(root)
  {
    if (root.isDiff)
      return {node: root, message: "Can't save diff."};
    if (!this.hasChildIncludingVirtual())
    {
      if (root.goal == GOAL_NONE &&
          this.nextMove() != root.firstMove &&
          !this.correctSource &&
          this.comment == '' &&
          this.markup.length == 0)
        return {node: this, message: "Last solver move not marked correct (unless there are comments or markups)"};
      if (root.goal != GOAL_NONE && this.status.isNone())
        return {node: this, message: "End position without status."};
    }

    for (let i = 0; i < this.children.length; ++i)
    {
      let result = this.children[i].checkTsumegoHeroCompatibility(root)
      if (result)
        return result;
    }
    return null;
  }

  root.setStatusSource = function(statusSource)
  {
    if (this.hasNonLocalChildIncludingVirtual())
      return false;
    this.statusSource = statusSource;
    this.statusSetAside = null;
    besogo.updateCorrectValues(this.getRoot());
    return true;
  }

  root.checkConsistency = function()
  {
    for (let i = 0; i < this.children.length; ++i)
      this.children[i].checkConsistency();

    if (this.statusSource)
      console.assert(!this.hasNonLocalChildIncludingVirtual());
    if (this.correctSource)
      console.assert(!this.hasNonLocalChildIncludingVirtual());
    if (this.nodeHashTable)
      console.assert(this.parent == null);
    console.assert(this.status != null);
  }

  root.hasChildIncludingVirtual = function()
  {
    return this.children.length != 0 || this.virtualChildren.length != 0;
  }

  root.hasNonLocalChildIncludingVirtual = function()
  {
    if (this.children.length == 0 && this.virtualChildren.length == 0)
      return false;
    for (let i = 0; i < this.children.length; ++i)
      if (!this.children[i].localEdit)
        return true;
    for (let i = 0; i < this.virtualChildren.length; ++i)
      if (!this.virtualChildren[i].target.localEdit)
        return true;
    return false;
  }

  root.hasChildDependingOnAutoPlay = function(autoPlay)
  {
    if (autoPlay)
      return this.hasNonLocalChildIncludingVirtual();
    return this.hasChildIncludingVirtual();
  }

  root.isNonLocalChildWithNoBetterStatus = function(child)
  {
    if (child.localEdit)
      return false;
    if (this.correct == CORRECT_GOOD)
      return true; // nothing better than correct;
    // Without a goal the statuses are none, and none is never better, so the reply has to refute the move by itself
    if (this.status && this.getRoot().goal != GOAL_NONE)
      return !child.status.better(this.status, this.getRoot().goal);
    if (child.correct == CORRECT_BAD)
      return true;
    return false;
  }

  root.countOfNonLocalChildrenIncludingVirtualWithNoBetterStatus = function()
  {
    let result = 0;
    for (let i = 0; i < this.children.length; ++i)
      if (this.isNonLocalChildWithNoBetterStatus(this.children[i]))
        ++result;

    if (result != 0) // if there are natural children, ignore the virtual child variations
      return result;

    for (let i = 0; i < this.virtualChildren.length; ++i)
      if (this.isNonLocalChildWithNoBetterStatus(this.virtualChildren[i].target))
        ++result;
    return result;
  }

  // The nodes the line can go on to: any move of the solver, but only the replies the autoplay may pick
  root.nodesToPlayOnTo = function()
  {
    let result = [];
    if (this.nextMove() == this.getRoot().firstMove)
    {
      for (let i = 0; i < this.children.length; ++i)
        if (!this.children[i].localEdit)
          result.push(this.children[i]);
      for (let i = 0; i < this.virtualChildren.length; ++i)
        if (!this.virtualChildren[i].target.localEdit)
          result.push(this.virtualChildren[i].target);
      return result;
    }

    for (let i = 0; i < this.children.length; ++i)
      if (this.isNonLocalChildWithNoBetterStatus(this.children[i]))
        result.push(this.children[i]);
    if (result.length != 0) // the autoplay ignores the virtual child variations when there are natural ones
      return result;
    for (let i = 0; i < this.virtualChildren.length; ++i)
      if (this.isNonLocalChildWithNoBetterStatus(this.virtualChildren[i].target))
        result.push(this.virtualChildren[i].target);
    return result;
  }

  // Whether the line can still end on a correct node from here, so a false means the problem is already failed
  root.canStillEndCorrect = function(visited = new Set())
  {
    if (this.localEdit)
      return false;
    if (this.correct == CORRECT_GOOD)
      return true;
    if (visited.has(this))
      return false;
    visited.add(this);
    return this.nodesToPlayOnTo().some(node => node.canStillEndCorrect(visited));
  }

  root.selectNonLocalChildIncludingVirtualWithNoBetterStatus = function(indexToSelect)
  {
    let currentIndex = 0;
    for (let i = 0; i < this.children.length; ++i)
      if (this.isNonLocalChildWithNoBetterStatus(this.children[i]))
        if (currentIndex == indexToSelect)
          return this.children[i];
        else
          ++currentIndex;
    for (let i = 0; i < this.virtualChildren.length; ++i)
      if (this.isNonLocalChildWithNoBetterStatus(this.virtualChildren[i].target))
        if (currentIndex == indexToSelect)
          return this.virtualChildren[i];
        else
          ++currentIndex;
    return null; // no child the autoplay may pick, as the best one for the opponent is a local edit
  }

  root.setGoal = function(goal)
  {
    console.assert(this.parent == null);
    this.goal = goal;
    this.goalText = undefined; // the goal chosen in the editor is written, not the one loaded
    besogo.updateCorrectValues(this);
  }

  root.applyTransformationOnRoot = function(transformation)
  {
    this.applyTransformation(this, transformation);
    this.firstMove = transformation.applyOnColor(this.firstMove);
  }

  root.applyTransformation = function(rootNode, transformation)
  {
    rootNode.nodeHashTable.erase(this);
    this.applyTransformationOnSetupStones(transformation);
    this.applyTransformationOnMove(transformation);
    this.applyTransformationOnMarkup(transformation);
    this.updateHash();
    rootNode.nodeHashTable.push(this);

    for (let i = 0; i < this.children.length; ++i)
      this.children[i].applyTransformation(rootNode, transformation);
    for (let i = 0; i < this.virtualChildren.length; ++i)
      this.virtualChildren[i].move = transformation.apply(this.virtualChildren[i].move, {x: sizeX, y: sizeY});
  }

  root.applyTransformationOnMove = function(transformation)
  {
    let oldMove = this.move;
    this.move = null;
    if (oldMove)
    {
      let newMove = transformation.apply(oldMove, {x: sizeX, y: sizeY});
      this.playMoveWithoutMutableCheck(newMove.x, newMove.y, transformation.applyOnColor(oldMove.color));
      --this.moveNumber;
    }
  }

  root.applyTransformationOnSetupStones = function(transformation)
  {
    // setupStones holds the change from the parent's stone, so the stone the setup leaves is placed again: below the
    // root, removing a black stone or turning a white one black isn't the colour of the change
    let oldSetupStones = this.setupStones;
    let stonesLeft = [];
    for (let i = 0; i < oldSetupStones.length; ++i)
      if (oldSetupStones[i])
      {
        let position = this.toXY(i);
        stonesLeft[i] = this.getStone(position.x, position.y);
      }
    this.setupStones = [];
    this.board = makeBoard(this.parent);
    for (let i = 0; i < oldSetupStones.length; ++i)
      if (oldSetupStones[i])
      {
        let newPosition = transformation.apply(this.toXY(i), {x: sizeX, y: sizeY});
        this.placeSetup(newPosition.x, newPosition.y, transformation.applyOnColor(stonesLeft[i]));
      }
  }

  root.applyTransformationOnMarkup = function(transformation)
  {
    let oldMarkup = this.markup;
    this.markup = [];
    for (let i = 0; i < oldMarkup.length; ++i)
      if (oldMarkup[i])
      {
        let position = this.toXY(i);
        let newPosition = transformation.apply(position, {x: sizeX, y: sizeY});
        this.markup[this.fromXY(newPosition.x, newPosition.y)] = oldMarkup[i];
      }
  }

  root.figureFirstToMove = function()
  {
    if (this.children.length == 0)
      return;
    for (let i = 0; i < this.children.length; ++i)
      if (this.children[i].move && this.children[i].move.color)
      {
        this.firstMove =  this.children[i].move.color;
        return;
      }
  }
  root.getCountOfLeafsWithoutStatus = function()
  {
    let result = 0;
    if (!this.hasNonLocalChildIncludingVirtual() && !this.statusSource)
      ++result;
    for (let i = 0; i < this.children.length; ++i)
      result += this.children[i].getCountOfLeafsWithoutStatus();
    return result;
  }

  root.getLeafWithoutStatus = function()
  {
    if (!this.hasNonLocalChildIncludingVirtual() && !this.statusSource)
      return this;
    for (let i = 0; i < this.children.length; ++i)
    {
      let result = this.children[i].getLeafWithoutStatus();
      if (result)
        return result;
    }
    return null;
  }

  root.unvisit = function()
  {
    this.visited = false;
    for (let i = 0; i < this.children.length; ++i)
      this.children[i].unvisit();
  }

  root.unvisitRecursion = function()
  {
    this.visitedInRecursion = false;
    for (let i = 0; i < this.children.length; ++i)
      this.children[i].unvisitRecursion();
  }

  root.getCorrespondingChild = function(otherChild)
  {
    for (let i = 0; i < this.children.length; ++i)
      if (this.children[i].move && otherChild.move && this.children[i].move.x == otherChild.move.x && this.children[i].move.y == otherChild.move.y)
        return this.children[i];
    return null;
  }

  root.wasAddedIncludingChildren = function()
  {
    this.diffInfo = besogo.makeAddedMoveDiffInfo();
    for (let i = 0; i < this.children.length; ++i)
      this.children[i].wasAddedIncludingChildren();
  }

  root.incorporateDiff = function(otherRoot)
  {
    this.isDiff = true;
    // before the removed moves are merged in, as they change what the tree makes of the moves around them
    this.compareWithPreviousVersion(otherRoot);
    this.incorporateDiffInternal(otherRoot);
  }

  // Records what differs in the positions that are in both versions, see besogo.compareNodeProperties
  root.compareWithPreviousVersion = function(previousNode)
  {
    let changes = besogo.compareNodeProperties(this, previousNode);
    if (changes.length)
    {
      this.diffInfo = besogo.makeDiffInfo();
      this.diffInfo.changes = changes;
    }
    for (let i = 0; i < this.children.length; ++i)
    {
      let previousChild = previousNode.getCorrespondingChild(this.children[i]);
      if (previousChild)
        this.children[i].compareWithPreviousVersion(previousChild);
    }
  }

  root.incorporateDiffInternal = function(otherRoot)
  {
    for (let i = 0; i < this.children.length; ++i)
    {
      let correspondingChild = otherRoot.getCorrespondingChild(this.children[i]);
      if (!correspondingChild)
        this.children[i].wasAddedIncludingChildren();
      else
        this.children[i].incorporateDiffInternal(correspondingChild);
    }

    for (let i = 0; i < otherRoot.children.length; ++i)
    {
      let otherChild = otherRoot.children[i];
      if (!otherChild.move || this.getCorrespondingChild(otherChild))
        continue;
      // The removed move can be illegal here, when the stones of the two versions differ, then it can't be shown
      let newChild = this.makeChild();
      if (!newChild.playMove(otherChild.move.x, otherChild.move.y))
        continue;
      this.registerChild(newChild);
      newChild.diffInfo = besogo.makeRemovedMoveDiffInfo();
      // shown, so the removed variation can be read, but not the + or status, which would change the tree
      newChild.comment = otherChild.comment;
      newChild.markup = otherChild.markup.slice();
      newChild.incorporateDiffInternal(otherChild);
    }
  }

	root.exportCorrectMoves = function()
	{
		let result = '';
		for (let i = 0; i < this.children.length; ++i)
			if (this.children[i].correct == CORRECT_GOOD)
			{
				result += String.fromCharCode(96 + this.children[i].move.x);
				result += String.fromCharCode(96 + this.children[i].move.y);
			}

		for (let i = 0; i < this.virtualChildren.length; ++i)
			if (this.virtualChildren[i].target.correct == CORRECT_GOOD)
			{
				result += String.fromCharCode(96 + this.virtualChildren[i].move.x);
				result += String.fromCharCode(96 + this.virtualChildren[i].move.y);
			}
		return result;
	}

  return root;
};
