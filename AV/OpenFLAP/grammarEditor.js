var latexit = "http://latex.codecogs.com/svg.latex?";
var arr;
$(document).ready(function () {
  "use strict";
  localStorage["jsav-speed"] = 1;
  var variables = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  // Only grammar pages load this controller. Keep shared editor CSS untouched.
  $('#container').addClass('grammar-editor-ui');
  if (!$('#av .jsavsettings').length) {
    $('<a>', {class: 'jsavsettings', href: '#', text: 'Settings',
      'aria-label': 'Grammar settings'}).prependTo('#av');
  }
  // JSAV creates its native narration button alongside playback controls.
  // Exercises use exercise controls instead; do not expose playback controls there.
  var narrationHost = $('#av .jsavcontrols').length ? null :
    $('<div>', {class: 'jsavcontrols', hidden: true}).appendTo('#av');
  var jsav = new JSAV("av");
  if (narrationHost) narrationHost.remove();
  // Keep JSAV's original handlers and narration wrapper; move only grammar controls.
  var utilityControls = $('<span>', {class: 'grammar-utility-controls new',
    role: 'group', 'aria-label': 'Narration and settings'}).prependTo('#container');
  var settingsButton = $('#av .jsavsettings').first();
  var narrationWrapper = settingsButton.closest('.new');
  utilityControls.append($('#av .jsavsound').first(), settingsButton);
  if (narrationWrapper.length && !narrationWrapper.children().length) narrationWrapper.remove();
  function syncEditingMode() {
    var matrix = $('#av .jsavmatrix').first();
    var deleting = matrix.hasClass('deleteMode');
    $('#editbutton').attr('aria-pressed', String(matrix.hasClass('editMode') && !deleting));
    $('#deletebutton').attr('aria-pressed', String(deleting));
    $('.grammar-edit-controls').prop('hidden', !matrix.hasClass('editMode') && !deleting);
  }
  new MutationObserver(syncEditingMode).observe(document.getElementById('av'), {
    subtree: true, childList: true, attributes: true, attributeFilter: ['class']
  });
  var arrow = String.fromCharCode(8594),
      lastRow,            // index of the last visible row (the empty row)
      //arr,                // the grammar
      backup = null,      // a copy of the original grammar (as a string) before it is transformed
      m,                  // the grammar table
      tGrammar,           // transformed grammar
      derivationTable,    // the derivation table shown during brute-force parsing
      parseTableDisplay,  // the parse table
      parseTree,          // parse tree shown during parsing slideshows
      parseTable,         // parse table used for pasing
      conflictTable,      // used for SLR parsing conflicts
      ffTable,            // table for FIRST and FOLLOW sets
      arrayStep,          // the position of FIRST or FOLLOW cells
      selectedNode,       // used for FA/graph editing
      modelDFA,           // DFA used to build SLR parse table
      builtDFA,           // DFA created by the user
      type = $("h1").attr('id'),               // type of parsing, can be bf, ll, slr
      grammars,           // stores grammar exercises, xml
      currentExercise = 0,// current exercise index
      multiple = false,   // if multiple grammar editing is enabled
      fi,                 // input box for matrix
      row,              // row number for input box
      col,              // column number for input box
      exerController;

  var parenthesis = "(";

  var lambda = String.fromCharCode(955),
      epsilon = String.fromCharCode(949),
      square = String.fromCharCode(9633),
      dot = String.fromCharCode(183),
      emptystring = lambda;
  /*
  If there is a grammar in local storage, load that grammar.
  This is used to import grammars from certain proofs.
  */
   //do not look at the storage if the editor is for an exercise
  var importKey = type === "editor" ? "transformedGrammar" : "grammar";
  if ((type == null || type === "editor") && localStorage[importKey]) {
    // the grammar is saved as a string of a list of strings:
    // turn each production into an array containing the left side, arrow, and right side
    // arr = _.map(localStorage['grammar'].split(','), function(x) {
    //   var d = x.split(arrow);
    //   d.splice(1, 0, arrow);
    //   return d;
    // });
    arr = JSON.parse(localStorage.getItem(importKey));
    lastRow = arr.length;
    // add an empty row for editing purposes (clicking the empty row allows the user to add productions)
    //arr.push(["S", arrow, "jZ"]);
    arr.push(["", arrow, ""]);
    // clear the grammar from local storage to prevent it from being loaded by other grammar tests
    localStorage.removeItem(importKey);
  } else {
    arr = new Array(20);    // arbitrary array size
    for (var i = 0; i < arr.length; i++) {
      arr[i] = ["", arrow, ""];
    }
    lastRow = 0;
  }

  // Function to initialize/reinitialize the grammar display
  var init = function () {
    if (m) {
      m.clear();
    }
    var m2 = jsav.ds.matrix(arr, {style: "table"});
    // hide all of the empty rows
    for (var i = lastRow + 1; i < arr.length; i++) {
      m2._arrays[i].hide();
    }
    layoutTable(m2, 2);
    if(type !== "transformation")
      m2.on('click', matrixClickHandler);
    return m2;
  };
  var cleanupFetchedSolution = function (fetArr) {
  var fetLastRow = fetArr.length - 1;
  //clean empty lines
  for (var i = fetArr.length - 1; i >= 0; i--) {
    if (fetArr[i][0] == "" && fetArr[i][2] == "")
    fetLastRow--;
    else
      break;
  }
    //build clean arr to init
  var cleanArr = []
  for (var i = 0; i < fetLastRow + 1; i++) {
    cleanArr.push([fetArr[i][0], arrow, fetArr[i][2]]);
  }
  return cleanArr;
  }

  var initGraphFromServer = function () {
    window.FetchStoredProgress().then(res => {
      if (res != null && res["progress"] != "") {
        var fetchedArr = JSON.parse(res["progress"]);
        arr = cleanupFetchedSolution(fetchedArr);
        lastRow = arr.length - 1;
        if (type == "grammarexercise") {
          m = init();
          fi = null;
          $('.jsavmatrix').addClass("editMode");
          exerController.updateExercise(0);
        }
      }
    }).catch(err => {
      console.log('fetch stored progress failed' + err);
    })
  };

  //Function sent to exercise constructor to initialize grammar exercises
  function initializeGrammarExercise() {
    clearAutomaticRestore();
    var arr2 = new Array(20);    // arbitrary array size
    for (var i = 0; i < arr2.length; i++) {
      arr2[i] = ["", arrow, ""];
    }
    lastRow = 0;
    arr = arr2;

    m = init();
    fi = null;
    $('.jsavmatrix').addClass("editMode");
    $('#av .jsavcanvas').addClass("fancy-scrollbar");
    $('#av .jsavcanvas').css("max-height", "400px");
    exerController.updateExercise(0);
  }

  function initializeTransformationExercise() {
    clearAutomaticRestore();
    exerciseLog.errorMessages = [];
    exerciseLog.errorsCount = 0;
    exerciseLog.numberOfSteps = 0;
    exerController.updateExercise(0);
  }

  //Function used by exercise object to show the model answer and to grade the solution by comparing the model answer with student answer.
  //In our case, we will make this function show the test cases only.
  function modelSolution(modeljsav) {
    var containHideTest = false;
    var testCases = exerController.tests[0]["testCases"];
    var list = [["Test Number", "Test String", "Accept/Reject"]];
    var testNum = 1;
    for (i = 0; i < testCases.length; i++) {
      var testCase = testCases[i];
      var hideOption = testCase.ShowTestCase;
      if (hideOption == false || hideOption == undefined) {
        containHideTest = true;
      }
      if (testCase.ShowTestCase) {
        var input = Object.keys(testCase)[0];
        //var inputResult = FiniteAutomaton.willReject(this.fa, input);
        list.push([testNum, input, testCase[input]]);
        testNum = testNum + 1;
      }
    }
    if (containHideTest) {
      list.push([testNum, "Hidden Test", "Hidden Solution"]);
    }
    var model = modeljsav.ds.matrix(list);
    //layoutTable(model);
    modeljsav.displayInit();
    return model;
  }

  // handler for grammar editing
  var matrixClickHandler = function(index, index2) {
    //console.log("row: " + row + " index: " + index + " col: " + col + " index2: " + index2 + " fi: " + fi + " m: " + m + " arr: " + arr);

    // if ((row != index || col != index2) && fi) {
    if (fi) {
      var input = fi.val();
      var regex = new RegExp(emptystring, g);
      input = input.replace(regex, "");
      input = input.replace(regex, "!");
      if (input === "" && col == 2) {
        input = emptystring;
      }
      // if (input === "" && col === 0) {
      //   alert('Invalid left-hand side.');
      //   return;
      // }
      if (col == 2 && _.find(arr, function(x) { return x[0] == arr[row][0] && x[2] == input && arr.indexOf(x) !== row;})) {
        alert('This production already exists.');
      }
      fi.remove();
      m.value(row, col, input);
      arr[row][col] = input;
      layoutTable(m, 2);
    }
    if ($('.jsavmatrix').hasClass('deleteMode')) {
      var nonempty = arr[index][0] !== '' || arr[index][2] !== '';
      if (!nonempty || confirm('Are you sure you want to delete this production?')) {
        if (lastRow === 0) {
          arr[0] = ['', arrow, ''];
        } else {
          arr.splice(index, 1);
          lastRow--;
          arr.push(['', arrow, '']);
        }
        m = init();
      }
      // A delete command applies to one row, including cancellation of its prompt.
      editMode();
      return;
    } else if ($('.jsavmatrix').hasClass('editMode')) {
      // ignore if the user clicked an arrow
      if (index2 === 1) {
        return;
      }
      focus(index, index2);
    } else if ($('.jsavmatrix').hasClass('addrowMode')) {
      addRow(index);
    }

  };


  function addRow(index){
    var newProduction = addProduction(index);
    layoutTable(m);
    if (newProduction) {
      focus(index + 1, 0);
    }
  }

  function focus(index, index2) {
    row = index; col = index2;
    var prev = m.value(index, index2);
    // create an input box for editing the cell
    $('#firstinput').remove();
    // Grammar symbols are text, not an HTML attribute (quotes/spaces are valid).
    var createInput = $('<input>', {type: 'text', id: 'firstinput'}).val(prev);
    createInput.on('focus', function () { this.value = this.value; });
    $('body').append(createInput);
    m._arrays[index]._indices[index2].element[0].scrollIntoView({block: "nearest", inline: "nearest"});
    var offset = m._arrays[index]._indices[index2].element.offset();
    var topOffset = offset.top;
    var leftOffset = offset.left;
    fi = $('#firstinput');
    fi.offset({top: topOffset, left: leftOffset});
    fi.outerHeight($('.jsavvalue').height());
    fi.width($(m._arrays[index]._indices[index2].element).width());
    fi.focus();
    // Keep the body-positioned cell editor aligned with the scrolling matrix.
    $('#av .jsavcanvas').off('scroll.grammarInput').on('scroll.grammarInput', function () {
      if (!fi || !fi.length || !m._arrays[row]) return;
      var cell = m._arrays[row]._indices[col].element;
      fi.offset(cell.offset());
      var bounds = this.getBoundingClientRect();
      var cellBounds = cell[0].getBoundingClientRect();
      fi.css('visibility', cellBounds.top >= bounds.top && cellBounds.bottom <= bounds.bottom ? 'visible' : 'hidden');
    });
    // finalize the changes to the grammar when the enter key is pressed
    var validKeys = [13, 9, 37, 38, 39, 40];
    // keys for functions
    fi.on('keydown keyup', function(event){
      var keyCode = event.keyCode;
      // Tab must be handled before the browser moves focus. Ignore its keyup
      // on the newly focused input so one press advances exactly one cell.
      if (keyCode === 9) {
        if (event.type !== 'keydown') return;
        event.preventDefault();
      } else if (event.type !== 'keyup') {
        return;
      }
      if (validKeys.indexOf(keyCode) !== -1) {
        var input = $(this).val();
        var regex = new RegExp(emptystring, g);
        input = input.replace(regex, "");
        input = input.replace(regex, "!");
        // if (input === "" && index2 === 2) {
        //   input = emptystring;
        // }
        // if (input === "" && col === 0) {
        //   alert('Invalid left-hand side.');
        //   return;
        // }
        // if (index2 == 2 && _.find(arr, function(x) { return x[0] == arr[index][0] && x[2] == input && arr.indexOf(x) !== index;})) {
        //   alert('This production already exists.');
        //   return;
        // }
        fi.remove();
        m.value(index, index2, input);
        arr[index][index2] = input;
        layoutTable(m, 2);
        switch (keyCode) {
        case 9:
          if (event.shiftKey) {
            if (index2 === 2) focus(index, 0);
            else if (index > 0) focus(index - 1, 2);
            else $('.grammar-menu summary, #addrowbutton').filter(':visible').first().focus();
          } else if (index2 === 0) {
            focus(index, 2);
          } else if (index < lastRow) {
            focus(index + 1, 0);
          } else if (addProduction(index)) {
            layoutTable(m);
            focus(index + 1, 0);
          } else {
            // Leave an empty final row without generating endless blank rows.
            $('.grammar-menu summary, #addrowbutton').filter(':visible').first().focus();
          }
          break;
        case 13:
          if (index2 == 0) {
            focus(index, 2);
          }
          else {
            // adding a new production
            addRow(index);
          }
          break;
        case 37:
          if (index2 == 2) {
            focus(index, 0);
          }
          break;
        case 38:
          if (index > 0) {
            focus(index - 1, index2);
          }
          break;
        case 39:
          if (index2 == 0) {
            focus(index, 2);
          }
          break;
        case 40:
          var newProduction = addProduction(index);
          layoutTable(m);
          if (newProduction) {
            focus(index + 1, 0);
          }
          else {
            focus(index + 1, index2);
          }
          break;
        default:
          break;
        }
      }
    });
  }

  // fired when document is clicked
  // saves current fi input value
  function defocus(e) {
    // Add Row has just opened the new cell; do not close it as the click bubbles.
    if ($(e.target).closest("#addrowbutton").length) return;
    if ($(e.target).hasClass("jsavvaluelabel")) return;
    if ($(e.target).hasClass("jsavvalue")) return;
    if ($(e.target).attr('id') == "firstinput") return;
    if (!fi || !fi.is(':visible')) return;
    var input = fi.val();
    var regex = new RegExp(emptystring, g);
    input = input.replace(regex, "");
    input = input.replace(regex, "!");
    if (input == "" && col == 2) {
      input = emptystring;
    }
    if (input === "" && col === 0) {
        //alert('Invalid left-hand side.');
        fi.remove();
        return;
    }
    if (col == 2 && _.find(arr, function(x) { return x[0] == arr[row][0] && x[2] == input && arr.indexOf(x) !== row;})) {
      alert('This production already exists.');
      return;
    }
    fi.remove();
    m.value(row, col, input);
    arr[row][col] = input;
    layoutTable(m, 2);
  }

  // Function to check to see if a new row should be added and lengthen the array
  var addProduction = function (index) {
    if (m.value(index, 0) && index == lastRow) {
      // if array out of bounds, double the array size and recreate the matrix
      if (lastRow == arr.length - 1 || lastRow == arr.length) {
        var l = arr.length;
        for (var i = 0; i < l; i++) {
          arr.push(['', arrow, '']);
        }
        m = init();
        $('.jsavmatrix').addClass('editMode');
      }
      if (!arr[index][2]) {
        arr[index][2] = lambda;
        m.value(index, 2, lambda);
      }
      m._arrays[lastRow + 1].show();
      lastRow++;
      return true;
    }
    return false;
  };

  // LL(1) parsing
  var llParse = function () {
    if(checkLHSVariables()){
      alert('Your production is unrestricted on the left hand side');
      return;
    }
    var firsts = {};
    var follows = {};
    var productions = _.map(_.filter(arr, function(x) { return x[0]}), function(x) {return x.slice();});
    if (productions.length === 0) {
      alert('No grammar.');
      return;
    }
    var pDict = {};     // a dictionary mapping left sides to right sides
    for (var i = 0; i < productions.length; i++) {
      if (!(productions[i][0] in pDict)) {
        pDict[productions[i][0]] = [];
      }
      pDict[productions[i][0]].push(productions[i][2]);
    }
    var derivers = {};  // variables that derive lambda
    var counter = 0;
    while (removeLambdaHelper(derivers, productions)) {
      counter++;
      if (counter > 500) {
        console.log(counter);
        break;
      }
    };
    // variables
    var v = {};
    // terminals
    var t = {};
    for (var i = 0; i < productions.length; i++) {
      var x = productions[i];
      v[x[0]] = true;
      for (var j = 0; j < x[2].length; j++) {
        if (variables.indexOf(x[2][j]) !== -1) {
          v[x[2][j]] = true;
        } else if (x[2][j] !== emptystring) {
          t[x[2][j]] = true;
        }
      }
    }
    v = Object.keys(v);
    v.sort();
    t = Object.keys(t);
    t.sort();
    t.push('$');

    // populate firsts and follows sets
    for (var i = 0; i < v.length; i++) {
      firsts[v[i]] = first(v[i], pDict, derivers).sort();
    }
    for (var i = 0; i < v.length; i++) {
      follows[v[i]] = follow(v[i], productions, pDict, derivers).sort();
    }
    /*
    parseTable is the parse table, while parseTableDisplay is the matrix displayed to the user.
    parseTableDisplay includes the row/column headers (which are ignored by the click handler).
    */
    parseTable = [];
    for (var i = 0; i < v.length; i++) {
      var a = [];
      for (var j = 0; j < t.length; j++) {
        a.push("");
      }
      parseTable.push(a);
    }
    // fill in parseTable
    for (var i = 0; i < productions.length; i++) {
      var pFirst = first(productions[i][2], pDict, derivers);
      var vi = v.indexOf(productions[i][0]);
      for (var j = 0; j < pFirst.length; j++) {
        var ti = t.indexOf(pFirst[j]);
        if (pFirst[j] !== emptystring && ti !== -1) {
          // exit parsing if a parse table conflict is found
          if (parseTable[vi][ti] && parseTable[vi][ti] !== productions[i][2]) {
            alert('This grammar is not LL(1)!');
            return;
          }
          parseTable[vi][ti] = productions[i][2];
        }
      }
      if (pFirst.indexOf(emptystring) !== -1) {
        var pFollow = follows[productions[i][0]];
        for (var j = 0; j < pFollow.length; j++) {
          var ti = t.indexOf(pFollow[j]);
          if (pFollow[j] !== emptystring && ti !== -1) {
            // exit parsing if a parse table conflict is found
            if (parseTable[vi][ti] && parseTable[vi][ti] !== productions[i][2]) {
              alert('This grammar is not LL(1)!');
              return;
            }
            parseTable[vi][ti] = productions[i][2];
          }
        }
      }
    }
    startParse();
    $('#followbutton').show();
    $('.jsavcontrols').hide();
    $(m.element).css("margin-left", "auto");
    // $(m.element).css('position', 'absolute');

    // create the table for FIRST and FOLLOW sets
    var ffDisplay = [];
    ffDisplay.push(["", "FIRST", "FOLLOW"]);
    for (var i = 0; i < v.length; i++) {
      var vv = v[i];
      ffDisplay.push([vv, "", ""]);
    }
    jsav.umsg('Define FIRST sets. ! is ' + emptystring + '.');
    ffTable = new jsav.ds.matrix(ffDisplay);
    // ffTable = new jsav.ds.matrix(ffDisplay, {left: "30px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
    arrayStep = 1;
    ffTable.click(firstFollowHandler);

    $('#followbutton').click(function () {
      var check = continueToFollow(firsts, follows);
      if (check) {
        $('#parsetablebutton').show();
      }
    });

    // Function to check FOLLOW set and transition to parse table editing
    var continueToParseTable = function () {
      $('#firstinput').remove();
      var incorrect = checkTable(firsts, follows);
      // provide option to complete FOLLOW sets automatically
      if (incorrect.length > 0) {
        var confirmed = confirm('The following sets are incorrect: ' + incorrect + '.\nFix automatically?');
        if (confirmed) {
          for (var i = 1; i < ffTable._arrays.length; i++) {
            var a = ffTable._arrays[i].value(0);
            ffTable.value(i, 2, follows[a]);
          }
          layoutTable(ffTable);
        } else {
          return;
        }
      }
      $(ffTable.element).off();
      $('#parsetablebutton').hide();
      $('#parsereadybutton').show();
      jsav.umsg('Fill entries in parse table. ! is ' + emptystring + '.');
      var pTableDisplay = [];
      pTableDisplay.push([""].concat(t));
      for (var i = 0; i < v.length; i++) {
        var toPush = [v[i]];
        for (var j = 0; j < parseTable[i].length; j++) {
          toPush.push('');
        }
        pTableDisplay.push(toPush);
      }
      parseTableDisplay = new jsav.ds.matrix(pTableDisplay);
      parseTableDisplay.addClass("parseTableDisplay");
      parseTableDisplay.click(llparseTableHandler);
    };
    $('#parsetablebutton').click(continueToParseTable);
    $('#parsereadybutton').click(function() {
      checkllParseTable(parseTableDisplay, parseTable);
    });

    // do the parsing
    var continueParse = function () {
      var inputString = prompt('Input string');
      if (inputString === null) {
        return;
      }
      startParse();
      $(m.element).css("margin-left", "auto");
      //$(m.element).css('position', 'absolute');
      var pTableDisplay = [];
      pTableDisplay.push([""].concat(t));
      for (var i = 0; i < v.length; i++) {
        pTableDisplay.push([v[i]].concat(parseTable[i]));
      }
      //jsav.label('Grammar', {relativeTo: m, anchor: "center top", myAnchor: "center bottom"});
      parseTableDisplay = new jsav.ds.matrix(pTableDisplay);
      layoutTable(parseTableDisplay);
      //parseTableDisplay = new jsav.ds.matrix(pTableDisplay, {left: "30px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
      var remainingInput = inputString + '$';
      // display remaining input and the parse stack
      updateSLRDisplay('<mark>' + remainingInput[0] + '</mark>' + remainingInput.substring(1), ' <mark>' + productions[0][0] + '</mark>');
      jsav.displayInit();
      parseTree = new jsav.ds.tree();

      var next;
      var parseStack = [parseTree.root(productions[0][0])];

      updateSLRDisplay('<mark>' + remainingInput[0] + '</mark>' + remainingInput.substring(1), "");
      var accept = true;

      parseTree.layout();
      counter = 0;
      while (true) {
        counter++;
        if (counter > 500) {
          console.warn(counter);
          break;
        }
        next = parseStack.pop();
        if (!next) {
          break;
        }
        var vi = v.indexOf(next.value());
        var ti = t.indexOf(remainingInput[0])
        // if the terminal on the stack and the next terminal in the input do not match, the string is rejected
        if (vi === -1 && next.value() !== remainingInput[0]) {
          accept = false;
          break;
        }
        jsav.step();
        // if terminal:
        if (vi !== -1) {
          var toAdd = parseTable[vi][ti];
          if (!toAdd) {
            accept = false;
            break;
          }
          for (var j = 0; j < parseTableDisplay._arrays.length; j++) {
            parseTableDisplay._arrays[j].unhighlight();
          }
          // highlight the relevant cell in the parse table (offset by 1 due to row/column headers)
          parseTableDisplay.highlight(vi + 1, ti + 1);
          var temp = [];
          // create parse tree nodes
          for (var i = 0; i < toAdd.length; i++) {
            // note: .child(x, y) creates a child node but returns the parent
            var n = next.child(i, toAdd[i]).child(i);
            if (v.indexOf(toAdd[i]) === -1) {
              n.addClass('terminal');
            }
            if (toAdd[i] !== emptystring) {
              temp.unshift(n);
            }
          }
          parseStack = parseStack.concat(temp);
          parseTree.layout();
        } else if (next.value() === remainingInput[0]) {
            remainingInput = remainingInput.substring(1);
        }
        updateSLRDisplay('<mark>' + remainingInput[0] + '</mark>' + remainingInput.substring(1),
           _.map(parseStack, function(x, k) {
          if (k === parseStack.length - 1) {return '<mark>' + x.value() + '</mark>';} return x.value();
        }));
      }
      jsav.step();
      if (accept && remainingInput[0] === '$' && !next) {
        jsav.umsg('"' + inputString + '" accepted');
      } else {
        jsav.umsg('"' + inputString + '" rejected');
      }
      for (var j = 0; j < parseTableDisplay._arrays.length; j++) {
        parseTableDisplay._arrays[j].unhighlight();
      }
      jsav.recorded();
    };
    // allow user to parse repeatedly with different inputs
    $('#parsebutton').click(continueParse);
  };

  // SLR(1) parsing helpers:
  // click handler for the nodes of the DFA being built
  var dfaHandler = function (e) {
    if (selectedNode) {
      selectedNode.unhighlight();
    }
    if ($('.jsavgraph').hasClass('addfinals')) {
      this.toggleClass('final');
    }
    else {
      this.highlight();
      // if node clicked is the toNode for the new edge
      // check for goto set
      if(selectedNode && localStorage['slrdfareturn']) {
        var newItemSet = localStorage['slrdfareturn'].replace(/,/g, '<br>');
        if (this.stateLabel() === newItemSet) {
          builtDFA.addEdge(selectedNode, this, {weight: localStorage['slrdfasymbol']});
          builtDFA.layout();
          jsav.umsg("Build the DFA: Click a state.");
          selectedNode.unhighlight();
          this.unhighlight();
          selectedNode = null;
          return;
        } else {
          alert('Incorrect.');
          this.unhighlight();
          return;
        }
      }
      // if node clicked is fromNode
      var pr = prompt('Grammar symbol for the transition?');
      if (!pr) {
        this.unhighlight();
        return;
      }
      var bEdges = this.getOutgoing();
      for (var i = 0; i < bEdges.length; i++) {
        if (bEdges[i].weight().split('<br>').indexOf(pr) !== -1) {
          alert('Transition already created.');
          this.unhighlight();
          return;
        }
      }
      selectedNode = this;
      var nodes = modelDFA.nodes();
      var checkNode;
      for (var next = nodes.next(); next; next = nodes.next()) {
        // get state label of the hidden node:
        var modelItems = next._stateLabel.element[0].innerHTML.split('<br>');
        // get state label of the visible node:
        var builtItems = this.stateLabel().split('<br>');
        // find the model node corresponding to the selected node:
        var inter = _.intersection(modelItems, builtItems);
        if (inter.length === modelItems.length && inter.length === builtItems.length) {
          checkNode = next;
          break;
        }
      }
      // find model edge corresponding to transition to be built
      var edges = checkNode.getOutgoing();
      for (var i = 0; i < edges.length; i++) {
        var w = edges[i].weight().split('<br>');
        if (w.indexOf(pr) !== -1) {
          // open goto window for user to fill out the item set
          var productions = _.filter(arr, function(x) {return x[0];});
          localStorage['slrdfaproductions'] = ["S'" + arrow + productions[0][0]].concat(_.map(productions, function(x) {return x.join('');}));
          localStorage['slrdfaitemset'] = this.stateLabel().split('<br>');
          localStorage['slrdfasymbol'] = pr;
          window.open('slrGoTo.html', '', 'width = 800, height = 750, screenX = 300, screenY = 25');
          jsav.umsg('Place the new node.');
          break;
        }
      }
      e.stopPropagation();
    }

  };

  // click handler for the DFA graph window/canvas
  var graphHandler = function (e) {
    // if adding initial node
    if (localStorage['slrdfareturn'] && localStorage['slrdfasymbol'] === 'initial') {
      var builtInitial = builtDFA.addNode({left: 50, top: 50}),
          nodeX = builtInitial.element.width() / 2.0,
          nodeY = builtInitial.element.height() / 2.0;
      $(builtInitial.element).offset({top: e.pageY - nodeY, left: e.pageX - nodeX});
      builtDFA.makeInitial(builtInitial);
      builtInitial.stateLabel(localStorage['slrdfareturn'].replace(/,/g, '<br>'));
      builtDFA.layout();
      localStorage.removeItem('slrdfareturn');
      localStorage.removeItem('slrdfasymbol');
      jsav.umsg('Build the DFA: Click a state.');
      return;
    }
    // if user has determined the next item set and is ready to place the new DFA node
    if(selectedNode && localStorage['slrdfareturn']) {
      var newItemSet = localStorage['slrdfareturn'].replace(/,/g, '<br>');
      var newItemSetArr = newItemSet.split('<br>');
      // check to see if the toNode has already been created
      var nodes = builtDFA.nodes();
      for (var next = nodes.next(); next; next = nodes.next()) {
        var sla = next.stateLabel().split('<br>');
        var inter = _.intersection(sla, newItemSetArr);
        if (inter.length === sla.length && inter.length === newItemSetArr.length) {
          alert('The node already exists!');
          return;
        }
      }
      // add new node
      var newNode = builtDFA.addNode(),
          nodeX = newNode.element.width() / 2.0,
          nodeY = newNode.element.height() / 2.0;
      $(newNode.element).offset({top: e.pageY - nodeY, left: e.pageX - nodeX});
      newNode.stateLabel(newItemSet);
      builtDFA.addEdge(selectedNode, newNode, {weight: localStorage['slrdfasymbol']});
      builtDFA.layout();
      jsav.umsg("Build the DFA: Click a state.");
      selectedNode.unhighlight();
      selectedNode = null;
    }
  };

  // Resolve from this script so nested exercise-authoring pages also work.
  function openBruteForceParser(page) {
    var productions = _.map(_.filter(arr, function(x) { return x[0]; }), function(x) { return x.slice(); });
    if (!productions.length) { alert('No grammar.'); return; }
    localStorage.setItem('grammars', JSON.stringify(productions));
    var editorScript = document.querySelector('script[src$="grammarEditor.js"]');
    window.open(new URL(page, editorScript.src).href);
  }
  function mbfParse() { openBruteForceParser('MBFParse.html'); }

  /*
  SLR(1) parsing
  Does not check to see if the grammar is correct format.
  */
  var slrParse = function () {
    if(checkLHSVariables()){
      alert('Your production is unrestricted on the left hand side');
      return;
    }
    var productions = _.map(_.filter(arr, function(x) { return x[0]}), function(x) {return x.slice();});
    if (productions.length === 0) {
      alert('No grammar.');
      return;
    }
    // variables:
    var v = {};
    // terminals:
    var t = {};
    for (var i = 0; i < productions.length; i++) {
      var x = productions[i];
      v[x[0]] = true;
      for (var j = 0; j < x[2].length; j++) {
        if (variables.indexOf(x[2][j]) !== -1) {
          v[x[2][j]] = true;
        } else if (x[2][j] !== emptystring) {
          t[x[2][j]] = true;
        }
      }
    }
    v = Object.keys(v);
    v.sort();
    t = Object.keys(t);
    t.sort();
    t.push('$');
    // terminals + variables:
    var tv = t.concat(v);
    // variables + terminals:
    var vt = v.concat(t);
    parseTable = [];
    for (var i = 0; i < productions.length; i++) {
      var a = [];
      for (var j = 0; j < tv.length; j++) {
        a.push("");
      }
      parseTable.push(a);
    }

    startParse();
    $(m.element).css("margin-left", "auto");
    // $(m.element).css('position', 'absolute');

    var slrM = [[0, "S'", arrow, productions[0][0]]];
    for (var i = 0; i < productions.length; i++) {
      var prod = productions[i];
      slrM.push([i + 1, prod[0], prod[1], prod[2]]);
    }
    if (m) {
      m.clear();
    }
    m = jsav.ds.matrix(slrM, {style: "table"});
    layoutTable(m);

    var ffDisplay = [];
    ffDisplay.push(["", "FIRST", "FOLLOW"]);
    for (var i = 0; i < v.length; i++) {
      var vv = v[i];
      ffDisplay.push([vv, "", ""]);
    }
    jsav.umsg('Define FIRST sets. ! is ' + emptystring + '.');
    ffTable = new jsav.ds.matrix(ffDisplay);
    // ffTable = new jsav.ds.matrix(ffDisplay, {left: "30px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
    arrayStep = 1;

    // build DFA to model the parsing stack
    modelDFA = jsav.ds.FA({width: '90%', height: 440, layout: 'automatic'});
    var sNode = modelDFA.addNode();
    modelDFA.makeInitial(sNode);
    sNode.stateLabel("S'" + arrow + dot + productions[0][0]);
    var nodeStack = [sNode];
    while (nodeStack.length > 0) {
      var nextNode = nodeStack.pop();
      nextNode.addClass('slrvisited');
      var items = addClosure(nextNode.stateLabel().split('<br>'), productions);
      nextNode.stateLabel(items.join('<br>'));
      for (var i = 0; i < vt.length; i++) {
        var symbol = vt[i];
        var nextItems = addClosure(goTo(items, symbol), productions);
        if (nextItems.length > 0) {
          var nodes = modelDFA.nodes();
          var toNode = null;
          // check if node has already been created
          for (var next = nodes.next(); next; next = nodes.next()) {
            var curItems = next.stateLabel().split('<br>');
            var inter = _.intersection(curItems, nextItems);
            if (inter.length === curItems.length && inter.length === nextItems.length) {
              toNode = next;
            }
          }
          if (!toNode) {
            toNode = modelDFA.addNode();
            toNode.stateLabel(nextItems.join('<br>'));
          }
          modelDFA.addEdge(nextNode, toNode, {weight: symbol});
          if (!toNode.hasClass('slrvisited')) {
            nodeStack.push(toNode);
          }
        }
      }
    }
    // add final states
    var nodes = modelDFA.nodes();
    for (var next = nodes.next(); next; next = nodes.next()) {
      var items = next.stateLabel().split('<br>');
      for (var i = 0; i < items.length; i++) {
        var r = items[i];
        if (r[r.length - 1] === dot) {
          next.addClass('final');
          break;
        }
      }
    }
    modelDFA.layout();

    // use DFA to generate the parse table
    var pDict = {};     // a dictionary mapping left sides to right sides
    for (var i = 0; i < productions.length; i++) {
      if (!(productions[i][0] in pDict)) {
        pDict[productions[i][0]] = [];
      }
      pDict[productions[i][0]].push(productions[i][2]);
    }
    var derivers = {};  // variables that derive lambda
    var counter = 0;
    while (removeLambdaHelper(derivers, productions)) {
      counter++;
      if (counter > 500) {
        console.log(counter);
        break;
      }
    };
    // get FIRSTs and FOLLOWs
    var firsts = {};
    for (var i = 0; i < v.length; i++) {
      firsts[v[i]] = first(v[i], pDict, derivers).sort();
    }
    var follows = {};
    for (var i = 0; i < v.length; i++) {
      follows[v[i]] = follow(v[i], productions, pDict, derivers).sort();
    }

    // add the extra S' -> S production
    pDict["S'"] = productions[0][0];
    if (productions[0][0] in derivers) {
      derivers["S'"] = true;
    }
    productions.unshift(["S'", arrow, productions[0][0]]);

    // Create parse table using the DFA
    nodes.reset();
    var index = 0;
    conflictTable = [];
    for (var next = nodes.next(); next; next = nodes.next()) {
      var row = [];
      var conflictRow = [];
      for (var j = 0; j < tv.length; j++) {
        row.push("");
        conflictRow.push([]);
      }
      parseTable.push(row);
      conflictTable.push(conflictRow);
      var edges = next.getOutgoing();
      for (var i = 0; i < edges.length; i++) {
        var w = edges[i].weight().split('<br>');
        for (var j = 0; j < w.length; j++) {
          var ti = t.indexOf(w[j]);
          if (ti !== -1) {
            var entry = 's' + edges[i].end().value().substring(1);
            parseTable[index][ti] = entry;
            conflictTable[index][ti].push(entry);
          } else {
            var vi = tv.indexOf(w[j]);
            parseTable[index][vi] = edges[i].end().value().substring(1);
          }
        }
      }
      if (next.hasClass('final')) {
        var l = next.stateLabel().split('<br>');
        var rItem = null;
        var rk = [];
        for (var i = 0; i < l.length; i++){
          if (l[i].indexOf(dot) === l[i].length - 1) {
            rItem = l[i].substring(0, l[i].length - 1);
            if (!rItem.split(arrow)[1]) {
              rItem = rItem + emptystring;
            }
            break;
          }
        }
        if (rItem.substr(0, 2) === "S'") {
          var ti = tv.indexOf('$');
          parseTable[index][ti] = 'acc';
        } else {
          for (var i = 0; i < productions.length; i++) {
            if (productions[i].join('') === rItem) {
              rk.push(i);
            }
          }
          for (var j = 0; j < rk.length; j++) {
            var followSet = follows[productions[rk[j]][0]];
            for (var i = 0; i < followSet.length; i++) {
              var ti = tv.indexOf(followSet[i]);
              parseTable[index][ti] = 'r' + rk[j];
              conflictTable[index][ti].push('r' + rk[j]);
            }
          }
        }
      }
      index++;
    }

    // var conflict = _.filter(conflictTable, function(row) {return _.filter(row, function(entry) {return entry.length > 1;});});

    var conflict = _.filter(conflictTable, function() {
      for (var r = 0; r < conflictTable.length; r++) {
        for (var c = 0; c < conflictTable[r].length; c++) {
          if (conflictTable[r][c].length > 1){
            return true;
          }
        }
      }
      return false;
    });

    console.log(conflict);

    modelDFA.hide();
    $('#followbutton').show();
    $('.jsavcontrols').hide();

    if (conflict.length > 0) {
      console.log("conflict.length: " + conflict.length);
      var contin = confirm("This grammar is not SLR(1)\nContinue?");
      if (!contin) {
        $('#backbutton').click();
        return;
      }
    }

    // interactable FIRST/FOLLOW, same as LL parsing
    ffTable.click(firstFollowHandler);
    $('#followbutton').click(function () {
      var check = continueToFollow(firsts, follows);
      if (check) {
        $('#slrdfabutton').show();
      }
    });
    // Function to check FOLLOW sets and initialize the DFA
    var continueToDFA = function () {
      $('#firstinput').remove();
      var incorrect = checkTable(firsts, follows);
      // provide option to complete the FOLLOW sets automatically
      if (incorrect.length > 0) {
        var confirmed = confirm('The following sets are incorrect: ' + incorrect + '.\nFix automatically?');
        if (confirmed) {
          for (var i = 1; i < ffTable._arrays.length; i++) {
            var a = ffTable._arrays[i].value(0);
            ffTable.value(i, 2, follows[a]);
          }
          layoutTable(ffTable);
        } else {
          return;
        }
      }
      $(ffTable.element).off();
      $('#slrdfabutton').hide();
      $('#parsetablebutton').show();
      jsav.umsg('Build the DFA: Click a state.');
      // create the DFA
      builtDFA = jsav.ds.FA({width: '90%', height: 440});
      builtDFA.enableDragging();
      builtDFA.click(dfaHandler);
      $('.jsavgraph').click(graphHandler);
      $('#av').append($('#dfabuttons'));
      $('#dfabuttons').show();
      var pr = confirm("Would you like to define the initial set yourself?");
      if (pr) {
        // user fills out the initial set in the goTo window and adds the initial node to the graph manually
        localStorage['slrdfaproductions'] = _.map(productions, function(x) {return x.join('');});
        localStorage['slrdfasymbol'] = 'initial';
        window.open('slrGoTo.html', '', 'width = 800, height = 750, screenX = 300, screenY = 25');
        jsav.umsg("Add the initial node.");
      } else {
        // initial state is added automatically
        var builtInitial = builtDFA.addNode({left: 50, top: 50});
        builtDFA.makeInitial(builtInitial);
        builtInitial.stateLabel(modelDFA.initial._stateLabel.element[0].innerHTML);
        builtDFA.layout();
      }
    };
    $('#slrdfabutton').click(continueToDFA);

    // Function to check the DFA and transition to the parse table
    var continueToParseTable = function () {
      var edges1 = modelDFA.edges();
      var edges2 = builtDFA.edges();
      var tCount1 = 0,
          tCount2 = 0,
          correctFinals = true;
      for (var next = edges1.next(); next; next = edges1.next()) {
        tCount1 = tCount1 + next.weight().split('<br>').length;
      }
      for (var next = edges2.next(); next; next = edges2.next()) {
        tCount2 = tCount2 + next.weight().split('<br>').length;
      }
      var bNodes = builtDFA.nodes();
      for (var next = bNodes.next(); next; next = bNodes.next()) {
        var nis = next.stateLabel().split('<br>');
        var ff = _.find(nis, function(x) {return x[x.length - 1] === dot; });
        if (ff && !next.hasClass('final')) {
          correctFinals = false;
          break;
        }
        if (!ff && next.hasClass('final')) {
          correctFinals = false;
          break;
        }
      }
      // if the number of transitions and number of nodes match, and final nodes are correct
      if (tCount1 !== tCount2 || modelDFA.nodeCount() !== builtDFA.nodeCount() || !correctFinals) {
        var confirmed = confirm('Not finished!\nFinish automatically?');
        // "finish automatically" = displaying the model DFA. This changes the layout.
        if (confirmed) {
          builtDFA.clear();
          modelDFA.show();
        } else {
          return;
        }
      }
      $('#dfabuttons').hide();
      $('#parsetablebutton').hide();
      $('#parsereadybutton').show();
      jsav.umsg('Fill entries in parse table. ! is ' + emptystring + '.');
      // initialize parse table display
      var pTableDisplay = [];
      pTableDisplay.push([""].concat(tv));
      for (var i = 0; i < modelDFA.nodeCount(); i++) {
        var toPush = [i];
        for (var j = 0; j < parseTable[i].length; j++) {
          toPush.push('');
        }
        pTableDisplay.push(toPush);
      }
      //jsav.label('Grammar', {relativeTo: m, anchor: "center top", myAnchor: "center bottom"});
      parseTableDisplay = new jsav.ds.matrix(pTableDisplay);
      parseTableDisplay.click(slrparseTableHandler);
    };
    $('#parsetablebutton').click(continueToParseTable);
    $('#parsereadybutton').click(function() {
      checkslrParseTable(parseTableDisplay, parseTable);
    });

    // do the parsing
    var continueParse = function () {
      $('#buttons').prepend($('#parsebutton'));
      var inputString = prompt('Input string');
      if (inputString === null) {
        return;
      }
      startParse();
      var slrM = [];
      for (var i = 0; i < productions.length; i++) {
        var prod = productions[i];
        slrM.push([i, prod[0], prod[1], prod[2]]);
      }
      if (m) {
        m.clear();
      }
      m = jsav.ds.matrix(slrM, {style: "table"});
      layoutTable(m);
      var pTableDisplay = [];
      pTableDisplay.push([""].concat(tv));
      for (var i = 0; i < modelDFA.nodeCount(); i++) {
        pTableDisplay.push([i].concat(parseTable[i]));
      }
      //parseTableDisplay = new jsav.ds.matrix(pTableDisplay, {left: "30px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
      $(m.element).css("margin-left", "auto");
      $(m.element).css("margin-top", "0px");
      parseTableDisplay = new jsav.ds.matrix(pTableDisplay);
      layoutTable(parseTableDisplay);
      // The parse 'tree' is a directed graph with layered output. This allows the tree to be built bottom up
      parseTree = new jsav.ds.graph({layout: "layered", directed: true});
      parseTree.element.addClass('parsetree');
      var remainingInput = inputString + '$';
      var parseStack = [0];
      var currentRow = 0;
      var accept = false;
      var displayOrder = [];
      updateSLRDisplay(remainingInput, productions[1][0]);

      $('.jsavcontrols').insertAfter($('.jsavmatrix:eq(1)'));
      $('.jsavoutput').insertAfter($('.jsavcontrols'));
      var container = document.getElementById("container");
      container.scrollTop = container.scrollHeight;

      jsav.displayInit();
      // m.hide();
      // parseTableDisplay.hide();
      updateSLRDisplay(remainingInput, "");

      counter = 0;
      while (true) {
        counter++;
        if (counter > 500) {
          console.warn(counter);
          break;
        }
        // index of the lookahead
        var lookAhead = tv.indexOf(remainingInput[0]);
        // parse table entry to be processed
        var entry = parseTable[currentRow][lookAhead];
        for (var j = 0; j < m._arrays.length; j++) {
          m.unhighlight(j);
        }
        for (var j = 0; j < parseTableDisplay._arrays.length; j++) {
          parseTableDisplay.unhighlight(j);
        }
        parseTableDisplay.highlight(currentRow + 1, lookAhead + 1);
        if (!entry) {
          break;
        }
        if (entry === 'acc') {
          accept = true;
          jsav.step();
          break;
        }
        if (entry[0] === 's') {             // shift
          // add parse tree node, and add items to the stack
          var term = parseTree.addNode(remainingInput[0]);
          term.addClass('terminal');
          parseStack.push(term);
          displayOrder.push(term);
          currentRow = Number(entry.substring(1));
          parseStack.push(currentRow);
          remainingInput = remainingInput.substring(1);
          parseTree.layout();
        } else if (entry[0] === 'r') {      // reduce
          var pIndex = Number(entry.substring(1));
          var p = productions[pIndex];
          m.highlight(pIndex);
          if (p[2] === emptystring) {
            var lNode = parseTree.addNode(emptystring);
            lNode.addClass('terminal');
            parseTree.layout();
            jsav.step();
            var par = parseTree.addNode(p[0]);
            parseTree.addEdge(par, lNode);
            var n = currentRow;
          } else {
            var par = parseTree.addNode(p[0]);
            var childs = [];
            for (var i = p[2].length - 1; i >= 0; i--) {
              parseStack.pop();
              childs.unshift(parseStack.pop());
            }
            for (var i = 0; i < childs.length; i++) {
              parseTree.addEdge(par, childs[i]);
            }
            var n = parseStack[parseStack.length - 1];
          }
          parseTree.layout();
          updateSLRDisplay(remainingInput,
            _.map(parseStack, function(x, k) {
            if (typeof x === 'number' || typeof x === 'string') {
              return x;
            }
            return x.value();
          }));
          jsav.step();
          parseStack.push(par);
          displayOrder.push(par);
          currentRow = Number(parseTable[n][tv.indexOf(p[0])]);
          for (var j = 0; j < parseTableDisplay._arrays.length; j++) {
            parseTableDisplay.unhighlight(j);
          }
          parseTableDisplay.highlight(n + 1, tv.indexOf(p[0]) + 1);
          parseStack.push(currentRow);
          parseTree.layout();
        }
        updateSLRDisplay(remainingInput,
           _.map(parseStack, function(x, k) {
          if (typeof x === 'number' || typeof x === 'string') {
            return x;
          }
          return x.value();
        }));
        jsav.step();
      }
      if (accept) {
        jsav.umsg('"' + inputString + '" accepted');
      } else {
        jsav.umsg('"' + inputString + '" rejected');
      }
      jsav.recorded();
    };
    $('#parsebutton').click(continueParse);
  };

  function updateSLRDisplay(remainingInput, stack) {
    jsav.umsg("<pre>Remaining Input: " + remainingInput + "\nStack: " + stack + "</pre>");
  }

  // Function to add closure to an item set
  var addClosure = function (items, productions) {
    // takes an array of strings
    var itemsStack = [];
    for (var i = items.length - 1; i >= 0; i--) {
      itemsStack.push(items[i]);
    }
    var next = itemsStack.pop();
    var counter = 0;
    while (next) {
      counter++;
      if(counter > 500) {
        console.warn(counter);
        break;
      }
      var di = next.indexOf(dot);
      if (di !== next.length - 1 && variables.indexOf(next[di + 1]) !== -1) {
        for (var j = 0; j < productions.length; j++) {
          if (productions[j][0] === next[di + 1]) {
            var r = productions[j][2];
            if (r === emptystring) {
              r = "";
            }
            var newItem = productions[j][0] + productions[j][1] + dot + r;
            if (items.indexOf(newItem) === -1) {
              itemsStack.unshift(newItem);
              items.push(newItem);
            }
          }
        }
      }
      next = itemsStack.pop();
    }
    return items;
  };
  // gets productions with the dot shifted over
  var goTo = function (items, symbol) {
    // takes an array of strings
    var newItems = [];
    for (var i = 0; i < items.length; i++) {
      var r = items[i];
      for (var j = r.indexOf(arrow); j < r.length; j++) {
        if (r[j] === symbol && r[j - 1] === dot) {
          newItems = _.union(newItems, [r.substring(0, j - 1) + symbol + dot + r.substring(j + 1)]);
        }
      }
    }
    return newItems;
  };





  // sets up window for proofs
  var startParse = function () {
    if (parseTree) {
      parseTree.clear();
      jsav.clear();
      jsav = new JSAV("av");
      m = init();
    }
    if (derivationTable) { derivationTable.clear();}
    if (ffTable) { ffTable.clear();}
    if (parseTableDisplay) { parseTableDisplay.clear();}
    if (modelDFA) { modelDFA.clear();}
    if (builtDFA) { builtDFA.clear();}
    if (tGrammar) { tGrammar.clear();}
    $("#firstinput").remove();
    $(".jsavmatrix").removeClass('editMode');
    $(".jsavmatrix").removeClass('deleteMode');
    $("#mode").html('');
    // $('#editbutton').hide();
    $('#deletebutton').hide();
    $('#addrowbutton').hide();
    $('#convertRLGbutton').hide();
    $('#convertCFGbuttonLL').hide();
    $('#convertCFGbuttonLR').hide();
    $('#transformbutton').hide();
    $('#addExerciseButton').hide();

    $('#identifybutton').hide();
    $('#clearbutton').hide();

    $('.jsavcontrols').show();
    if (type !== "ll" && type !== "slr") $('#backbutton').show();
    $('#bfpbutton').hide();
    $('#mbfpbutton').hide();
    $('#llbutton').hide();
    $('#slrbutton').hide();
    $('#files').hide();
    $('#cykbutton').hide();
    $(m.element).css("margin-left", "50px");
    // m._arrays[lastRow].hide();
  };

  var replaceCharAt = function (str, index, ch) {
    if (index < 0 || index > str.length - 1) {
      return str;
    } else {
      return str.substring(0, index) + ch + str.substring(index + 1);
    }
  };

  // gets FIRST set
  var first = function (str, pDict, lambdaVars) {
    if (!str) {
      return [];
    }
    if (str === emptystring) {
      return [emptystring];
    } if (str.length === 1){
      if (variables.indexOf(str) === -1) {
        return [str];
      } else {
        var ret = [];
        var strings = pDict[str];
        if (!strings) {
          alert("Error: this grammar is not LL(1)");
          return;
        }
        for (var i = 0; i < strings.length; i++) {
          if (strings[i][0] !== str) {
            ret = _.union(ret, first(strings[i], pDict, lambdaVars));
          } else if (str in lambdaVars) {
            ret = _.union(ret, first(strings[i].substring(1), pDict, lambdaVars));
          }
        }
        return ret;
      }
    } else if (str.length > 1) {
      if (!(str[0] in lambdaVars)) {
        return first(str[0], pDict, lambdaVars);
      } else {
        return _.union(_.without(first(str[0], pDict, lambdaVars), emptystring), first(str.substring(1), pDict, lambdaVars));
      }
    }
  };
  // gets FOLLOW set
  var follow = function (str, productions, pDict, lambdaVars) {
    var ret = [];
    if (str === productions[0][0]) {
      ret.push('$');
    }
    for (var i = 0; i < productions.length; i++) {
      var p = productions[i][2] + '$';
      for (var j = 0; j < p.length - 1; j++) {
        if (p[j] === str) {
          if (j === p.length - 2) {
            if (productions[i][0] !== str) {
              ret = _.union(ret, follow(productions[i][0], productions, pDict, lambdaVars));
            }
          } else {
            var nextSymbol = first(p.substring(j + 1), pDict, lambdaVars);
            ret = _.union(ret, _.without(nextSymbol, emptystring));
            if (nextSymbol.indexOf(emptystring) !== -1) {
              if (productions[i][0] !== str) {
                ret = _.union(ret, follow(productions[i][0], productions, pDict, lambdaVars));
              }
            }
          }
        }
      }
    }
    return ret;
  };

  var getLeaves = function(node) {
    var leaves = [];
    if (node.childnodes == false) {
      return leaves.concat(node);
    } else {
      for (var i = 0; i < node.childnodes.length; i++) {
        leaves = leaves.concat(getLeaves(node.child(i)));
      }
      return leaves;
    }
  };

  // change editing modes
  var editMode = function() {
    $('.jsavmatrix').addClass("editMode");
    $('.jsavmatrix').removeClass("deleteMode");
    $('.jsavmatrix').removeClass("addrowMode");
    $('#mode').empty();
    jsav.umsg('');
    syncEditingMode();
  };
  var deleteMode = function(event) {
    // Save an active cell before entering or leaving the one-row delete command.
    if (event) defocus(event);
    fi = null;
    if ($('#av .jsavmatrix').first().hasClass('deleteMode')) {
      editMode();
      return;
    }
    $('.jsavmatrix').addClass('deleteMode').removeClass('addrowMode editMode');
    $('#mode').empty();
    jsav.umsg('');
    syncEditingMode();
  };
  var addrowMode = function(){

    if (lastRow === arr.length - 1 || lastRow === arr.length) {
      var l = arr.length;
      for (var i = 0; i < l; i++) {
        arr.push(['', arrow, '']);
      }
      m = init();
      $('.jsavmatrix').addClass('editMode');
      // if (!arr[index][2]) {
      //     arr[index][2] = lambda;
      //     m.value(index, 2, lambda);
      // }

    }
    m._arrays[lastRow + 1].show();
    lastRow++;
    layoutTable(m);
    jsav.umsg('');
    $('.jsavmatrix').addClass("editMode");
    $('.jsavmatrix').removeClass("deleteMode");
    $('.jsavmatrix').removeClass("addrowMode");
    focus(lastRow, 0);
  }

  //=================================
  // Transformations (automatic)

  // remove lambda productions
  var removeLambda = function (silent) {
    var derivers = {};  // variables that derive lambda
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    var counter = 0;
    // find lambda-deriving variables
    while (removeLambdaHelper(derivers, productions)) {
      counter++;
      if (counter > 500) {
        console.log(counter);
        break;
      }
    };
    if (!silent && productions[0][0] in derivers) {
      alert('The start variable derives ' + emptystring + '.');
    }
    var transformed = [];
    // remove lambda productions
    productions = _.filter(productions, function(x) { return x[2] !== emptystring;});
    transformed = transformed.concat(productions);
    for (var i = 0; i < productions.length; i++) {
      var p = productions[i];
      // Keep or omit each nullable occurrence independently. Replacing by
      // character value loses alternatives when the same variable repeats.
      var variants = [''];
      for (var position = 0; position < p[2].length; position++) {
        var symbol = p[2][position];
        var expanded = [];
        for (var candidate = 0; candidate < variants.length; candidate++) {
          expanded.push(variants[candidate] + symbol);
          if (symbol in derivers) expanded.push(variants[candidate]);
        }
        variants = _.uniq(expanded);
      }
      for (var j = 0; j < variants.length; j++) {
        var replaced = variants[j];
        // Preserve the existing convention of excluding empty productions.
        if (replaced && !_.find(transformed, function(x) { return x[0] === p[0] && x[2] === replaced; })) {
          transformed.push([p[0], arrow, replaced]);
        }
      }
    }
    var ret = _.map(transformed, function(x) {return x.join('');});
    return ret;
  };

  /*
  Function to find lambda-deriving variables.
  A variable derives lambda if it directly produces lambda or if its right side is
  composed only of lambda-deriving variables.
  Used during parsing as well.
  */
  function removeLambdaHelper(set, productions) {
    for (var i = 0; i < productions.length; i++) {
      if (productions[i][2] === emptystring || _.every(productions[i][2], function(x) { return x in set;})) {
        if (!(productions[i][0] in set)) {
          set[productions[i][0]] = true;
          return true;
        }
      }
    }
    return false;
  };
  // check if browser supports generators
  var isGeneratorSupported = function () {
    try {
      eval("(function*(){})()");
      return true;
    } catch(err){
      console.log(err);
      console.log("No generator support.");
      return false;
    }
  }
  // creates a generator for the combinations of variables to remove
  if (isGeneratorSupported()) {
    /*
    Generator function.
    Getting combinations should be reimplemented since generators do no have universal browser support.
    */
    var getCombinations = function* (str, l) {
      for (var i = 0; i < str.length; i++) {
        if (l === 1) {
          yield [str[i]];
        } else {
          var n = getCombinations(str.substring(i + 1), l - 1);
          for (var next = n.next(); next.value; next = n.next()) {
            yield [str[i]].concat(next.value);
          }
        }
      }
    };
  }

  // remove unit productions
  var removeUnit = function (options) {
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    var start = productions.length ? productions[0][0] : null;
    var pDict = {};
    // a dictionary mapping left sides to right sides
    for (var i = 0; i < productions.length; i++) {
      if (!(productions[i][0] in pDict)) {
        pDict[productions[i][0]] = [];
      }
      pDict[productions[i][0]].push(productions[i][2]);
    }
    var counter = 0;
    while (removeUnitHelper(productions, pDict)) {
      counter++;
      if (counter > 500) {
        if (options && options.strict) throw new Error('Automatic conversion reached its unit-removal limit.');
        console.log(counter);
        break;
      }
    };
    // remove original unit productions
    productions = _.filter(productions, function(x) {
      return !(x[2].length === 1 && variables.indexOf(x[2]) !== -1);
    });
    productions = _.filter(productions, function (r) { return r[0] === start; }).concat(
      _.filter(productions, function (r) { return r[0] !== start; }));
    if (!_.some(productions, function (r) { return r[0] === start; })) productions = [];
    var ret = _.map(productions, function(x) {return x.join('');});
    return ret;
  };

  // Function to find a unit production and add one of the replacement productions
  var removeUnitHelper = function (productions, pDict) {
    for (var i = 0; i < productions.length; i++) {
      if (productions[i][2].length === 1 && variables.indexOf(productions[i][2]) !== -1) {
        // An undefined variable has no replacement productions.
        var p = pDict[productions[i][2]] || [];
        var n;
        for (var j = 0; j < p.length; j++) {
          if (p[j].length === 1 && variables.indexOf(p[j]) !== -1) {
            continue;
          } else if (!_.find(productions, function(x){ return x[0] === productions[i][0] && x[2] === p[j];})) {
            n = p[j];
            break;
          }
        }
        if (n) {
          productions.push([productions[i][0], arrow, n]);
          pDict[productions[i][0]].push(n);
          return true;
        }
      }
    }
    return false;
  };

   // remove useless productions
  var removeUseless = function () {
    var derivers = {};  // variables that derive a string of terminals
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    if (!productions.length) return [];
    var start = productions[0][0];
    var counter = 0;
    while (findDerivable(derivers, productions)) {
      counter++;
      if (counter > 500) {
        console.log(counter);
        break;
      }
    };
    // Preserve the original start, even if its rules are all nonproductive.
    if (!(start in derivers)) return [];
    var transformed = [];
    // remove productions which do not derive a string of terminals
    for (var i = 0; i < productions.length; i++) {
      if (_.every(productions[i][2], function(x) { return x in derivers || variables.indexOf(x) === -1;})) {
        transformed.push(productions[i]);
      }
    }
    // No productive rules means the language is empty; there is no graph to traverse.
    if (transformed.length === 0) return [];
    var pDict = {};   // dictionary to hold reachable variables
    for (var i = 0; i < transformed.length; i++) {
      if (!(transformed[i][0] in pDict)) {
        pDict[transformed[i][0]] = [];
      }
      // map left hand side to the variables in the right hand side
      var r = _.uniq(_.filter(transformed[i][2], function(x) {return variables.indexOf(x) !== -1;}));
      pDict[transformed[i][0]] = _.union(pDict[transformed[i][0]], r);
    }
    var visited = {};
    visited[start] = true;
    // find reachable variables and map them in pDict
    findReachable(start, pDict, visited);
    // remove unreachable productions
    transformed = _.filter(transformed, function(x) { return x[0] === start || pDict[start].indexOf(x[0]) !== -1;});
    var ret = _.map(transformed, function(x) {return x.join('');});
    return ret;
  };
  // Function to get variables which can derive a string of terminals
  var findDerivable = function (set, productions) {
    for (var i = 0; i < productions.length; i++) {
      if (_.every(productions[i][2], function(x) { return x in set || variables.indexOf(x) === -1;})) {
        if (!(productions[i][0] in set)) {
          set[productions[i][0]] = true;
          return true;
        }
      }
    }
    return false;
  };
  // FADepthFirstSearch on the dictionary
  var findReachable = function (start, pDict, visited) {
    for (var i = 0; i < pDict[start].length; i++) {
      if (!(pDict[start][i] in visited)) {
        visited[pDict[start][i]] = true;
        findReachable(pDict[start][i], pDict, visited);
        pDict[start] = _.union(pDict[start], pDict[pDict[start][i]]);
      }
    }
  };

  // convert to Chomsky Normal Form
  var convertToChomsky = function (options) {
    var v = {};
    // find all the variables in the grammar
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    for (var i = 0; i < productions.length; i++) {
      var x = productions[i];
      // change RHS to an array
      x[2] = x[2].split("");
      v[x[0]] = true;
      for (var j = 0; j < x[2].length; j++) {
        if (variables.indexOf(x[2][j]) !== -1) {
          v[x[2][j]] = true;
        }
      }
    }
    // an array of all the temporary variables
    var tempVars = [];
    // counter for D(n) variables
    var varCounter = 1;
    // replace terminals with equivalent variables where necessary
    for (var i = 0; i < productions.length; i++) {
      if (productions[i][2].length === 1 && variables.indexOf(productions[i][2][0]) === -1) {
        continue;
      } else {
        var r = productions[i][2];
        for (var j = 0; j < r.length; j++) {
          if (r[j].length === 1 && variables.indexOf(r[j]) === -1) {
            var temp = "B(" + r[j] + ")";
            if (!_.find(productions, function(x) { return x[0] === temp;})) {
              productions.push([temp, arrow, [r[j]]]);
              tempVars.push(temp);
            }
            r[j] = temp;
          }
        }
      }
    }
    // Function to break productions down into pairs of variables
    var chomskyHelper = function () {
      for (var i = 0; i < productions.length; i++) {
        var r = productions[i][2];
        if (r.length === 1 && variables.indexOf(r[0]) === -1) {
          continue;
        } else if (r.length > 2) {
          var temp = "D(" + varCounter + ")";
          var temp2 = r.splice(1, r.length - 1, temp);
          var present = _.find(productions, function(x) { return x[0].length > 1 && x[2].join('') === temp2.join('');});
          if (present) {
            r[1] = present[0];
          } else {
            productions.push([temp, arrow, temp2]);
            tempVars.push(temp);
            varCounter++;
          }
          return true;
        }
      }
      return false;
    };
    var counter = 0;
    while (chomskyHelper()) {
      counter++;
      if (counter > 500) {
        if (options && options.strict) throw new Error('Automatic conversion reached its CNF conversion limit.');
        console.log(counter);
        break;
      }
    }
    if (options && options.tokens) return productions;
    for (var i = 0; i < productions.length; i++) {
      var x = productions[i];
      x[2] = x[2].join("");
    }
    var ret = _.map(productions, function(x) {return x.join('');});
    return ret;
  };

  // Both automatic conversion and guided CNF export rename whole symbols,
  // without changing the source table or interpreting temporary names as regexes.
  function nameChomskyVariables(tokenRows) {
    var allSymbols = _.uniq(_.flatten(_.map(tokenRows, function (rule) {
      return [rule[0]].concat(rule[2]);
    })));
    var temporary = _.filter(allSymbols, function (symbol) { return symbol.length > 1; });
    var available = _.difference(variables.split(''), allSymbols);
    if (temporary.length > available.length) throw new Error('Not enough unused variables to name the converted grammar.');
    var names = {};
    _.each(temporary, function (symbol, i) { names[symbol] = available[i]; });
    return _.map(tokenRows, function (rule) {
      return [names[rule[0]] || rule[0], arrow, _.map(rule[2], function (symbol) {
        return names[symbol] || symbol;
      }).join('')];
    });
  }

  // Adapted from the retired no-interactable-transform editor's sequential
  // pipeline. All stages use the maintained helpers above. Keep computation
  // atomic: even a limit/error must leave the student's working grammar intact.
  function computeAutomaticTransformation(input) {
    if (!input.length) throw new Error('Enter a grammar before converting.');
    var original = _.map(input, function (rule) { return rule.slice(); });
    if (original.length > 128 || _.reduce(original, function (n, r) { return n + r[2].length; }, 0) > 2048) {
      throw new Error('This grammar is too large for automatic conversion.');
    }
    _.each(original, function (rule) {
      if (!/^[A-Z]$/.test(rule[0]) || typeof rule[2] !== 'string') {
        throw new Error('Automatic conversion requires a context-free grammar with single uppercase variables.');
      }
      if (/[\uD800-\uDFFF]/.test(rule[2]) || (rule[2].indexOf(emptystring) !== -1 && rule[2] !== emptystring)) {
        throw new Error('Use single-character terminals and λ only for a complete empty right side.');
      }
      if (rule[2] === '') rule[2] = emptystring;
    });
    var saved = arr, start = original[0][0], nullable = {}, steps = [];
    try {
      arr = original;
      while (removeLambdaHelper(nullable, arr)) { /* At most 26 variable additions. */ }
      var acceptsEmpty = start in nullable;
      if (_.some(arr, function (rule) { return rule[2].indexOf(start) !== -1; })) {
        var unused = _.find(variables.split(''), function (v) {
          return !_.some(arr, function (rule) { return rule[0] === v || rule[2].indexOf(v) !== -1; });
        });
        if (!unused) throw new Error('A new start variable is needed, but all uppercase variables are in use.');
        arr = [[unused, arrow, start]].concat(arr);
        start = unused;
      }
      var expansion = _.reduce(arr, function (total, rule) {
        var count = _.filter(rule[2].split(''), function (s) { return s in nullable; }).length;
        return total + Math.pow(2, count);
      }, 0);
      if (expansion > 10000) throw new Error('Too many nullable alternatives for automatic conversion.');
      function applyStage(name, operation) {
        if (!arr.length) { steps.push(name + ': 0'); return; }
        var result = operation();
        var rows = _.map(result, function (production) {
          var at = production.indexOf(arrow);
          return [production.slice(0, at), arrow, production.slice(at + 1)];
        });
        // Helpers use the first rule as start; do not silently promote another
        // variable if the original start disappears during a stage.
        arr = _.filter(rows, function (r) { return r[0] === start; }).concat(
          _.filter(rows, function (r) { return r[0] !== start; }));
        if (!_.some(arr, function (r) { return r[0] === start; })) arr = [];
        steps.push(name + ': ' + arr.length);
      }
      applyStage('Nullable removal', function () { return removeLambda(true); });
      applyStage('Unit removal', function () { return removeUnit({strict: true}); });
      applyStage('Useless-production removal', removeUseless);
      var tokens = arr.length ? convertToChomsky({tokens: true, strict: true}) : [];
      var rows = nameChomskyVariables(tokens);
      if (acceptsEmpty) rows.push([start, arrow, emptystring]);
      rows = _.filter(rows, function (r, i) {
        return !_.some(rows.slice(0, i), function (previous) { return previous[0] === r[0] && previous[2] === r[2]; });
      });
      rows = _.filter(rows, function (r) { return r[0] === start; }).concat(
        _.filter(rows, function (r) { return r[0] !== start; }));
      if (!_.every(rows, function (r) {
        return /^[A-Z]$/.test(r[0]) && (/^[A-Z]{2}$/.test(r[2]) ||
          (r[2].length === 1 && variables.indexOf(r[2]) === -1 && r[2] !== emptystring) ||
          (r[0] === start && r[2] === emptystring));
      })) throw new Error('Automatic conversion did not finish; the original grammar has been kept.');
      steps.push('CNF: ' + rows.length);
      return {rows: rows, start: start, originalStart: original[0][0], acceptsEmpty: acceptsEmpty, steps: steps};
    } finally {
      arr = saved;
    }
  }

  //=================================
  // Transformations (interactive)

  // Function to check to see if a step should be skipped
  // Use the same JSON row format consumed by the standalone editor.
  var transformationStart = null;
  function orderTransformationRows(rows, start) {
    if (!rows.some(function (r) { return r[0] === start; })) return [];
    return rows.filter(function (r) { return r[0] === start; }).concat(
      rows.filter(function (r) { return r[0] && r[0] !== start; }));
  }
  function exportTransformedGrammar(productions) {
    var rows = _.map(productions, function(production) {
      var separator = production.indexOf(arrow);
      return [production.slice(0, separator), arrow, production.slice(separator + arrow.length)];
    });
    rows = orderTransformationRows(rows, transformationStart || (rows[0] && rows[0][0]));
    localStorage.setItem('transformedGrammar', JSON.stringify(rows));
    window.open('grammarEditor.html', '');
  }

  var checkTransform = function (strP, g) {
    var inter = _.intersection(strP, g);
    if (inter.length === strP.length && inter.length === g.length) {
      return true;
    }
    return false;
  };
  var automaticOriginal = null;
  function automaticTransformAllowed() {
    var setting = document.body.getAttribute('data-allow-automatic-transform');
    // Guided transformation exercises use a separate matrix/step grader; an
    // automatic replacement must not bypass that workflow.
    return (type === 'editor' && setting !== 'false') ||
      (type === 'grammarexercise' && setting === 'true');
  }
  function clearAutomaticRestore() {
    automaticOriginal = null;
    $('#restoreAutomaticGrammar').remove();
  }
  function automaticallyTransformGrammar(event) {
    if (!automaticTransformAllowed()) return;
    if (event) defocus(event);
    var before = _.map(_.filter(arr, function (r) { return r[0]; }), function (r) { return r.slice(); });
    var converted;
    try {
      converted = computeAutomaticTransformation(before);
    } catch (error) {
      jsav.umsg(error.message);
      return;
    }
    if (JSON.stringify(before) === JSON.stringify(converted.rows)) {
      jsav.umsg('The grammar is already in Chomsky Normal Form.');
      return;
    }
    automaticOriginal = before;
    arr = converted.rows.concat([['', arrow, '']]);
    lastRow = converted.rows.length;
    fi = null;
    $('#firstinput').remove();
    m = init();
    editMode();
    $('#restoreAutomaticGrammar').remove();
    $('<button>', {type: 'button', id: 'restoreAutomaticGrammar', text: 'Restore Original Grammar'})
      .insertAfter($('#backbutton').length ? '#backbutton' : '#autoTransformButton').on('click', function () {
        if (!automaticOriginal) return;
        arr = _.map(automaticOriginal, function (r) { return r.slice(); });
        lastRow = arr.length;
        arr.push(['', arrow, '']);
        fi = null;
        $('#firstinput').remove();
        m = init();
        clearAutomaticRestore();
        editMode();
        jsav.umsg('Original grammar restored.');
      });
    jsav.umsg(converted.rows.length ? 'Automatic conversion completed. ' + converted.steps.join('; ') +
      (converted.start !== converted.originalStart ? '. New start variable: ' + converted.start + '.' : '.') +
      (converted.acceptsEmpty ? ' The empty string is preserved.' : '') :
      'Automatic conversion completed: the grammar generates no terminal strings.');
  }

  // Function to start grammar transformation
  var transformGrammar = function () {
    if (typeof getCombinations === "undefined") {
      console.error("No generator support.");
      return;
    }
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    if (productions.length === 0) {
      alert('No grammar.');
      return;
    }
    transformationStart = productions[0][0];
    // apply each transformation to the original grammar to find which step to start with
    var noLambda = removeLambda();
    var noUnit = removeUnit();
    var noUseless = removeUseless();
    var fullChomsky = convertToChomsky();
    var strP = _.map(productions, function(x) {return x.join('');});
    // store original grammar for reloading later
    backup = "" + strP;

    if (!checkTransform(strP, noLambda)) {
      interactableLambdaTransform(noLambda);
    } else if (!checkTransform(strP, noUnit)) {
      interactableUnitTransform(noUnit);
    } else if (!checkTransform(strP, noUseless)) {
      interactableUselessTransform(noUseless);
    } else if (!checkTransform(strP, fullChomsky)) {
      interactableChomsky(fullChomsky);
    } else {
      backup = null;
      jsav.umsg('Grammar already in Chomsky Normal Form.');
      return true;
    }
  };

  var interactableLambdaTransform = function (noLambda) {
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    m = init();
    startParse();
    $('.jsavcontrols').hide();
    $(m.element).css("margin-left", "auto");
    var derivers = {};  // variables that derive lambda
    var counter = 0;
    // find lambda-deriving variables
    while (removeLambdaHelper(derivers, productions)) {
      counter++;
      if (counter > 500) {
        console.log(counter);
        break;
      }
    };
    var transformed = noLambda;           // the finished transformation, as a reference
    var tArr = [].concat(productions);    // the transformed grammar, for the user to finish
    tArr.push(["", arrow, ""]);
    var builtLambdaSet = [];              // the set of lambda-deriving variables, for the user to create
    // handler for the table for finding the lambda-deriving variables
    var findLambdaHandler = function (index) {
      for (var i = 0; i < this._arrays.length; i++) {
        this.unhighlight(i);
      }
      this.highlight(index);
      var vv = this.value(index, 0);
      var found = builtLambdaSet.indexOf(vv);
      if ((vv in derivers) && found === -1) {
        builtLambdaSet.push(vv);
        jsav.umsg(vv + ' added! Set that derives ' + emptystring + ': [' + builtLambdaSet + ']');
        if (builtLambdaSet.length === Object.keys(derivers).length) {
          for (var i = 0; i < m._arrays.length; i++) {
            m.unhighlight(i);
          }
          m.element.off();
          continueLambda();
        }
      } else if (!(vv in derivers)) {
        jsav.umsg(vv + ' does not derive ' + emptystring + '. Set that derives ' + emptystring + ': [' + builtLambdaSet + ']');
      } else if (found !== -1) {
        jsav.umsg(vv + ' already selected! Set that derives ' + emptystring + ': [' + builtLambdaSet + ']');
      }
    };
    // handler for the table for removing lambda-productions and adding equivalent productions
    var removeLambdaHandler = function (index, index2) {
      if (this.value(index, 0)) {
        if (this.value(index, 2) === emptystring) {
          tArr.splice(index, 1);
          // creating the new table before deleting the previous one keeps the window in the same position
          var tempG = jsav.ds.matrix(tArr);
          tGrammar.clear();
          tGrammar = tempG;
          layoutTable(tGrammar, 2);
          //tGrammar = jsav.ds.matrix(tArr, {left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
          tGrammar.click(removeLambdaHandler);
        } else {
          alert('This production should not be deleted.');
          return;
        }
      } else {
        var input1 = prompt('Left side?');
        if (!input1) {
          return;
        }
        var input2 = prompt('Right side?');
        if (!input2) {
          return;
        }
        var toAdd = input1 + arrow + input2;
        if (transformed.indexOf(toAdd) === -1) {
          alert('This production is not part of the reformed grammar.');
          return;
        } if (_.map(tArr, function(x) {return x.join('');}).indexOf(toAdd) !== -1) {
          alert('This production is already in the grammar.');
          return;
        }
        tArr[index] = [input1, arrow, input2];
        tArr.push(["", arrow, ""]);
        var tempG = jsav.ds.matrix(tArr);
        tGrammar.clear();
        tGrammar = tempG;
        layoutTable(tGrammar, 2);
        //tGrammar = jsav.ds.matrix(tArr, {left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
        tGrammar.click(removeLambdaHandler);
      }
      if (tArr.length - 1 === transformed.length && !_.find(tArr, function(x){return x[2] === emptystring})) {
        var confirmed = confirm('Grammar completed; export?');
        // if export, open the completed grammar in a new tab
        if (confirmed) {
          exportTransformedGrammar(transformed);
        }
        tArr = orderTransformationRows(tArr, transformationStart);
        tArr.push(['', arrow, '']);
        arr = tArr;
        lastRow = arr.length - 1;
        // check which step to proceed to
        if (!tArr[0][0]) {
          if (modelDFA) modelDFA.hide();
          jsav.umsg("The language is empty; transformation completed with an empty grammar.");
          return;
        }
        var strT = _.map(tArr, function(x) {return x.join('')});
        var noUnit = removeUnit();
        if (!checkTransform(strT, noUnit)) {
          interactableUnitTransform(noUnit);
          return;
        }
        var noUseless = removeUseless();
        if (!checkTransform(strT, noUseless)) {
          interactableUselessTransform(noUseless);
          return;
        }
        var fullChomsky = convertToChomsky();
        if (!checkTransform(strT, fullChomsky)) {
          interactableChomsky(fullChomsky);
          return;
        } else {
          jsav.umsg("Grammar transformation finished.");
        }
      }
    };
    // transition from finding lambda-deriving variables to modifying the grammar
    var continueLambda = function () {
      jsav.umsg("Modify the grammar to remove " + emptystring + ". Set that derives " + emptystring + ": [" + builtLambdaSet + ']');
      //$(m.element).css("margin-left", "50px");
      tGrammar = jsav.ds.matrix(tArr);
      layoutTable(tGrammar, 2);
      //tGrammar = jsav.ds.matrix(tArr, {left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
      tGrammar.click(removeLambdaHandler);
    };
    m.click(findLambdaHandler);
    jsav.umsg("Removing " + emptystring + "-productions: Select variables that derive " + emptystring + ".");
  };

  var interactableUnitTransform = function (noUnit) {
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    m = init();
    startParse();
    $('.jsavcontrols').hide();
    var v = [];
    for (var i = 0; i < productions.length; i++) {
      if (v.indexOf(productions[i][0]) === -1) {
        v.push(productions[i][0]);
      }
    }
    // Include RHS-only variables so every unit-production edge can be drawn.
    for (var ruleIndex = 0; ruleIndex < productions.length; ruleIndex++) {
      var rhs = productions[ruleIndex][2];
      for (var symbolIndex = 0; symbolIndex < rhs.length; symbolIndex++) {
        if (variables.indexOf(rhs[symbolIndex]) !== -1 && v.indexOf(rhs[symbolIndex]) === -1) {
          v.push(rhs[symbolIndex]);
        }
      }
    }
    $(m.element).css("margin-left", "auto");
    modelDFA = jsav.ds.graph({layout: "layered", directed: true});    //VDG
    //modelDFA.css('display', 'inline-block')
    //m.element.css('display', 'inline-block')
    //$('#av').css('text-align', 'center')
    //modelDFA = jsav.ds.graph({left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top", layout: "layered", directed: true});
    for (var i = 0; i < v.length; i++) {
      modelDFA.addNode(v[i]);
    }
    modelDFA.layout();
    var unitProductions = _.filter(productions, function(x) {
      return x[2].length === 1 && variables.indexOf(x[2]) !== -1 && x[0] !== x[2];
    });
    // Dependency graphs represent distinct, non-reflexive unit relations.
    unitProductions = _.uniq(unitProductions, false, function (r) { return r[0] + arrow + r[2]; });
    selectedNode = null;
    // handler for the VDG for adding transitions
    var unitVdgHandler = function () {
      this.highlight();
      if (selectedNode) {
        var self = this;
        if (selectedNode.value() === this.value()) {
          selectedNode.unhighlight();
          self.unhighlight();
          selectedNode = null;
          return;
        }
        if (_.find(unitProductions, function(x) {return x[0] === selectedNode.value() && x[2] === self.value();})) {
          var newEdge = modelDFA.addEdge(selectedNode, self);
          if (newEdge) {modelDFA.layout();}
          jsav.umsg('Transition added.');
          if (modelDFA.edgeCount() === unitProductions.length) {
            modelDFA.element.off();
            selectedNode.unhighlight();
            self.unhighlight();
            selectedNode = null;
            continueUnit();
            return;
          }
        } else {
          jsav.umsg('Transition is not part of VDG.');
        }
        selectedNode.unhighlight();
        self.unhighlight();
        selectedNode = null;
      } else {
        selectedNode = this;
      }
    };
    var tArr = [].concat(productions);
    tArr.push(["", arrow, ""]);
    // handler for the table for removing unit productions and adding equivalent productions
    var removeUnitHandler = function (index, index2, e) {
      if (this.value(index, 0)) {
        // delete production
        if (this.value(index, 2).length === 1 && variables.indexOf(this.value(index, 2)) !== -1) {
          tArr.splice(index, 1);
          var tempG = jsav.ds.matrix(tArr);
          tGrammar.clear();
          tGrammar = tempG;
          layoutTable(tGrammar, 2);
          //tGrammar = jsav.ds.matrix(tArr, {top: "50px", relativeTo: modelDFA, anchor: "left bottom", myAnchor: "left top"});
          tGrammar.click(removeUnitHandler);
        } else {
          alert('This production should not be deleted.');
          return;
        }
      } else {
        var input1 = prompt('Left side?');
        if (!input1) {
          return;
        }
        var input2 = prompt('Right side?');
        if (!input2) {
          return;
        }
        var toAdd = input1 + arrow + input2;
        if (noUnit.indexOf(toAdd) === -1) {
          alert('This production is not part of the reformed grammar.');
          return;
        } if (_.map(tArr, function(x) {return x.join('');}).indexOf(toAdd) !== -1) {
          alert('This production is already in the grammar.');
          return;
        }
        tArr[index] = [input1, arrow, input2];
        tArr.push(["", arrow, ""]);
        var tempG = jsav.ds.matrix(tArr);
        tGrammar.clear();
        tGrammar = tempG;
        layoutTable(tGrammar, 2);
        //tGrammar = jsav.ds.matrix(tArr, {top: "50px", relativeTo: modelDFA, anchor: "left bottom", myAnchor: "left top"});
        tGrammar.click(removeUnitHandler);
      }
      if (tArr.length - 1 === noUnit.length && !_.find(tArr, function(x){return x[2].length === 1 && variables.indexOf(x[2]) !== -1})) {
        var confirmed = confirm('Grammar completed; export?');
        if (confirmed) {
          exportTransformedGrammar(noUnit);
        }
        tArr = orderTransformationRows(tArr, transformationStart);
        tArr.push(['', arrow, '']);
        arr = tArr;
        lastRow = arr.length - 1;
        if (!tArr[0][0]) {
          if (modelDFA) modelDFA.hide();
          jsav.umsg("The language is empty; transformation completed with an empty grammar.");
          return;
        }
        var strT = _.map(tArr, function(x) {return x.join('')});
        var noUseless = removeUseless();
        if (!checkTransform(strT, noUseless)) {
          interactableUselessTransform(noUseless);
          return;
        }
        var fullChomsky = convertToChomsky();
        if (!checkTransform(strT, fullChomsky)) {
          interactableChomsky(fullChomsky);
          return;
        } else {
          jsav.umsg("Grammar transformation finished.");
        }
      }
    };
    // transition from creating VDG to modifying the grammar
    var continueUnit = function () {
      jsav.umsg('Modify the grammar to remove unit productions. Click on unit productions to remove them and click on the empty row to add new productions. Self-unit rules can be removed directly without drawing a loop.');
      tGrammar = jsav.ds.matrix(tArr);
      layoutTable(tGrammar, 2);
      //tGrammar = jsav.ds.matrix(tArr, {top: "50px", relativeTo: modelDFA, anchor: "left bottom", myAnchor: "left top"});
      tGrammar.click(removeUnitHandler);
      //$('.jsavcanvas').height(modelDFA.element.height() + 150 + tGrammar.element.height());
    };
    jsav.umsg('Removing unit productions: Complete unit production visualization by adding edges to indicate rules between variables.');
    if (unitProductions.length) modelDFA.click(unitVdgHandler);
    else {
      modelDFA.hide();
      continueUnit();
    }
  };

  var interactableUselessTransform = function (noUseless) {
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    m = init();
    startParse();
    $('.jsavcontrols').hide();
    $(m.element).css("margin-left", "auto");

    var derivers = {};  // variables that derive a string of terminals
    var counter = 0;
    while (findDerivable(derivers, productions)) {
      counter++;
      if (counter > 500) {
        console.log(counter);
        break;
      }
    };
    if (!Object.keys(derivers).length) {
      arr = [['', arrow, '']];
      lastRow = 0;
      m = init();
      if (modelDFA) modelDFA.hide();
      $('#emptyGrammarExport').remove();
      $('<button>', {type: 'button', id: 'emptyGrammarExport', text: 'Export Empty Grammar'})
        .insertAfter('#backbutton').on('click', function () { exportTransformedGrammar([]); });
      $('#backbutton').one('click.emptyGrammar', function () { $('#emptyGrammarExport').remove(); });
      jsav.umsg('No variables derive terminal strings. The language is empty; transformation completed with an empty grammar.');
      return;
    }
    var builtDeriveSet = [];      // set of terminal-deriving variables, for the user to create
    // handler for the table for finding terminal-deriving variables
    var findDeriveHandler = function (index) {
      for (var i = 0; i < this._arrays.length; i++) {
        this.unhighlight(i);
      }
      this.highlight(index);
      var vv = this.value(index, 0);
      var found = builtDeriveSet.indexOf(vv);
      if ((vv in derivers) && found === -1) {
        builtDeriveSet.push(vv);
        jsav.umsg(vv + ' added! Variables that predicate terminals: [' + builtDeriveSet + ']');
        if (builtDeriveSet.length === Object.keys(derivers).length) {
          for (var i = 0; i < m._arrays.length; i++) {
            m.unhighlight(i);
          }
          m.element.off();
          continueUseless();
        }
      } else if (!(vv in derivers)) {
        jsav.umsg(vv + ' does not predicate terminals. Variables that predicate terminals: [' + builtDeriveSet + ']');
      } else if (found !== -1) {
        jsav.umsg(vv + ' already selected! Variables that predicate terminals: [' + builtDeriveSet + ']');
      }
    };
    // handler for the table for removing unreachable productions
    var removeUselessHandler = function (index, index2, e) {
      if (this.value(index, 0)) {
        if (noUseless.indexOf(this.value(index, 0) + arrow + this.value(index, 2)) === -1) {
          tArr.splice(index, 1);
          var tempG = jsav.ds.matrix(tArr);
          tGrammar.clear();
          tGrammar = tempG;
          layoutTable(tGrammar, 2);
          //tGrammar = jsav.ds.matrix(tArr, {top: "50px", relativeTo: modelDFA, anchor: "left bottom", myAnchor: "left top"});
          tGrammar.click(removeUselessHandler);
        } else {
          alert('This production should not be deleted.');
          return;
        }
      }
      if (tArr.length - 1 === noUseless.length && !_.find(tArr, function(x){return x[2].length === 1 && variables.indexOf(x[2]) !== -1})) {
        var confirmed = confirm('Grammar completed; export?');
        if (confirmed) {
          exportTransformedGrammar(noUseless);
        }
        tArr = orderTransformationRows(tArr, transformationStart);
        tArr.push(['', arrow, '']);
        arr = tArr;
        lastRow = arr.length - 1;
        if (!tArr[0][0]) {
          if (modelDFA) modelDFA.hide();
          jsav.umsg("The language is empty; transformation completed with an empty grammar.");
          return;
        }
        var strT = _.map(tArr, function(x) {return x.join('')});
        var fullChomsky = convertToChomsky();
        if (!checkTransform(strT, fullChomsky)) {
          interactableChomsky(fullChomsky);
          return;
        } else {
          jsav.umsg("Grammar transformation finished.");
        }
      }
    };

    var tArr = [].concat(productions);
    tArr = _.filter(tArr, function(x) {
      return x[0] in derivers && _.every(x[2], function(y) {return variables.indexOf(y) === -1 || y in derivers});
    });
    tArr.push(["", arrow, ""]);
    // find transitions of the VDG
    var tProductions = {};
    for (var i = 0; i < productions.length; i++) {
      var vv = productions[i][0];
      var r = productions[i][2];
      if (vv in derivers) {
        if (!(vv in tProductions)) {
          tProductions[vv] = [];
        }
        for (var j = 0; j < r.length; j++) {
          if (variables.indexOf(r[j]) !== -1 && tProductions[vv].indexOf(r[j]) === -1) {
            if (r[j] !== vv && r[j] in derivers){
              tProductions[vv].push(r[j]);
            }
          }
        }
      }
    }
    var tCount = 0;
    for (var i in tProductions) {
      tCount = tCount + tProductions[i].length;
    }
    selectedNode = null;
    // handler for the VDG for adding transitions
    var uselessVdgHandler = function () {
      this.highlight();
      if (selectedNode) {
        var self = this;
        if (selectedNode.value() === this.value()) {
          selectedNode.unhighlight();
          self.unhighlight();
          selectedNode = null;
          return;
        }
        if (_.find(productions, function(x) {return x[0] === selectedNode.value() && x[2].indexOf(self.value()) !== -1;})) {
          var newEdge = modelDFA.addEdge(selectedNode, self);
          if (newEdge) { modelDFA.layout();}
          jsav.umsg('Transition added.');
          if (modelDFA.edgeCount() === tCount) {
            modelDFA.element.off();
            selectedNode.unhighlight();
            self.unhighlight();
            selectedNode = null;
            continueUselessSecond();
            return;
          }
        } else {
          jsav.umsg('Transition is not part of VDG.');
        }
        selectedNode.unhighlight();
        self.unhighlight();
        selectedNode = null;
      } else {
        selectedNode = this;
      }
    };
    // transition from finding terminal-deriving variables to creating the VDG
    var continueUseless = function () {
      //$(m.element).css("margin-left", "50px")
      //modelDFA = jsav.ds.graph({left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top", layout: "layered", directed: true});
      var da = Object.keys(derivers);
      // Self dependencies do not add reachability edges.
      if (tCount > 0) {
        modelDFA = jsav.ds.graph({layout: "layered", directed: true});
        for (var i = 0; i < da.length; i++) {
          modelDFA.addNode(da[i]);
        }
        modelDFA.layout();
        modelDFA.click(uselessVdgHandler);
        jsav.umsg('Complete dependency graph by adding edges between variables. Variables that predicate terminals: [' + builtDeriveSet + ']');
      } else {
        continueUselessSecond();
      }
    };
    // transition from VDG to removing useless productions
    var continueUselessSecond = function () {
      jsav.umsg('Modify the grammar to remove useless productions. Click on unreachable productions to remove them.');
      tGrammar = jsav.ds.matrix(tArr);
      layoutTable(tGrammar, 2);
      //tGrammar = jsav.ds.matrix(tArr, {top: "50px", relativeTo: modelDFA, anchor: "left bottom", myAnchor: "left top"});
      tGrammar.click(removeUselessHandler);
    };
    jsav.umsg('Removing useless productions: Select variables that derive terminals.');
    m.click(findDeriveHandler);
  };

  var interactableChomsky = function (fullChomsky) {
    var productions = _.map(_.filter(arr, function(x) { return x[0];}), function(x) { return x.slice();});
    m = init();
    startParse();
    $('.jsavcontrols').hide();

    $(m.element).css("margin-left", "auto");
    //$(m.element).css("margin-left", "15%");
    $(m.element).css('position', 'absolute');

    // array holding the productions
    var tArr = [].concat(productions);
    // Right sides are arrays (unlike the matrix, where RHS is a string)
    _.each(tArr, function(x) { x[2] = x[2].split('');});
    var varCounter = 1;
    $('#cnfExportButton').remove();
    var exportButton = $('<button type="button" id="cnfExportButton" disabled>Export Grammar</button>');
    $('#backbutton').after(exportButton);
    $('#backbutton').one('click.cnfExport', function () { exportButton.remove(); });
    var isComplete = function () {
      return _.every(tArr, function (rule) {
        var rhs = rule[2];
        return (rhs.length === 1 && variables.indexOf(rhs[0][0]) === -1) ||
          (rhs.length === 2 && _.every(rhs, function (symbol) {
            return variables.indexOf(symbol[0]) !== -1;
          }));
      });
    };

    // handler for the table for converting productions
    var chomskyHandler = function (index) {
      for (var i = 0; i < this._arrays.length; i++) {
        this.unhighlight(i);
      }
      this.highlight(index);
      var r = tArr[index][2];
      if (r.length === 1 && variables.indexOf(r[0]) === -1) {
        jsav.umsg('Conversion unneeded.');
        return;
      }
      if (r.length === 2 && variables.indexOf(r[0][0]) !== -1 && variables.indexOf(r[1][0]) !== -1) {
        jsav.umsg('Conversion unneeded.');
        return;
      }
      var sliceIn = [];
      // replace terminals
      for (var i = 0; i < r.length; i++) {
        if (r[i].length === 1 && variables.indexOf(r[i]) === -1) {
          var tempB = "B(" + r[i] + ")";
          if (!_.find(tArr.concat(sliceIn), function(x) {return x[0] === tempB;})) {
            sliceIn.push([tempB, arrow, [r[i]]]);
          }
          r[i] = tempB;
        }
      }
      if (sliceIn.length > 0) {
        tArr = tArr.slice(0, index + 1).concat(sliceIn).concat(tArr.slice(index + 1));
        var tempG = jsav.ds.matrix(_.map(tArr,function(x){return [x[0], x[1], x[2].join('')]; }));
        tGrammar.clear();
        tGrammar = tempG;
        layoutTable(tGrammar, 2);
        //tGrammar = jsav.ds.matrix(_.map(tArr,function(x){return [x[0], x[1], x[2].join('')];}), {left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
        tGrammar.click(chomskyHandler);
        for (var i = 0; i < sliceIn.length + 1; i++) {
          tGrammar.highlight(index + i);
        }
      } else {
        // replace variables
        var tempD = "D(" + varCounter + ")";
        var temp2 = r.splice(1, r.length - 1, tempD);
        var present = _.find(tArr, function(x) { return x[0].length > 1 && x[2].join('') === temp2.join(''); });
        if (present) {
          r[1] = present[0];
        } else {
          tArr.splice(index + 1, 0, [tempD, arrow, temp2]);
          varCounter++;
          var tempG = jsav.ds.matrix(_.map(tArr, function(x){return [x[0], x[1], x[2].join('')]; }));
          tGrammar.clear();
          tGrammar = tempG;
          layoutTable(tGrammar, 2);
          //tGrammar = jsav.ds.matrix(_.map(tArr,function(x){return [x[0], x[1], x[2].join('')];}), {left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
          tGrammar.click(chomskyHandler);
          tGrammar.highlight(index);
          tGrammar.highlight(index + 1);
        }
      }
      jsav.umsg('Converted.');
      if (isComplete()) {
        jsav.umsg('All productions completed.');
        tGrammar.element.off();
        exportButton.prop('disabled', false);
        for (var i = 0; i < tGrammar._arrays.length; i++) {
          tGrammar.unhighlight(i);
        }
      }
    };
    // attempts to convert and export the completed CNF grammar
    var attemptExport = function () {
      try {
        exportTransformedGrammar(_.map(nameChomskyVariables(tArr), function (rule) { return rule.join(''); }));
      } catch (error) {
        alert(error.message);
      }
    };

    tGrammar = jsav.ds.matrix(_.map(tArr, function(x){return [x[0], x[1], x[2].join('')]; }));
    layoutTable(tGrammar, 2);
    //tGrammar = jsav.ds.matrix(_.map(tArr,function(x){return [x[0], x[1], x[2].join('')];}), {left: "50px", relativeTo: m, anchor: "right top", myAnchor: "left top"});
    tGrammar.click(chomskyHandler);

    exportButton.on('click', attemptExport);
    exportButton.prop('disabled', !isComplete());
    jsav.umsg('Converting to Chomsky Normal Form: convert productions of the grammar on the right by clicking on them.');
  };

  //=================================
  // Conversions

  // Function to check if the grammar is right-linear
  var checkRightLinear = function () {
    var productions = _.filter(arr, function(x) { return x[0]});
    for (var i = 0; i < productions.length; i++) {
      var r = productions[i][2];
      for (var j = 0; j < r.length; j++) {
        if (variables.indexOf(r[j]) !== -1 && j !== r.length - 1) {
          return false;
        }
      }
    }
    return true;
  };

  // download finished FA/PDA
  var serializeGraphToXML = function (graph) {
    var text = '<?xml version="1.0" encoding="UTF-8"?>';
      text = text + "<structure>";
      text = text + "<type>fa</type>"
      text = text + "<automaton>"
      var nodes = graph.nodes();
      for (var next = nodes.next(); next; next = nodes.next()) {
        var left = next.position().left;
        var top = next.position().top;
        var i = next.hasClass("start");
        var f = next.hasClass("final");
        var label = next.stateLabel();
        text = text + '<state id="' + next.value().substring(1) + '" name="' + next.value() + '">';
        text = text + '<x>' + left + '</x>';
        text = text + '<y>' + top + '</y>';
        if (label) {
          text = text + '<label>' + label + '</label>';
        }
        if (i) {
          text = text + '<initial/>';
        }
        if (f) {
          text = text + '<final/>';
        }
        text = text + '</state>';
      }
      var edges = graph.edges();
      for (var next = edges.next(); next; next = edges.next()) {
        var fromNode = next.start().value().substring(1);
        var toNode = next.end().value().substring(1);
        var w = next.weight().split('<br>');
        for (var i = 0; i < w.length; i++) {
          text = text + '<transition>';
          text = text + '<from>' + fromNode + '</from>';
          text = text + '<to>' + toNode + '</to>';
          if (w[i] === emptystring) {
            text = text + '<read/>';
          } else {
            text = text + '<read>' + w[i] + '</read>';
          }
          text = text + '</transition>';
        }
      }
      text = text + "</automaton></structure>"
      return text;
  };
  var exportConvertedFA = function () {
    var downloadData = "text/xml;charset=utf-8," + encodeURIComponent(serializeGraphToXML(builtDFA));
    $('#download').html('<a href="data:' + downloadData + '" target="_blank" download="fa.jff">Download FA</a>');
    $('#download a')[0].click();
    $('#download').html('');
  };
  var serializePDAToXML = function (graph) {
    var text = '<?xml version="1.0" encoding="UTF-8"?>';
      text = text + "<structure>";
      text = text + "<type>pda</type>"
      text = text + "<automaton>"
      var nodes = graph.nodes();
      for (var next = nodes.next(); next; next = nodes.next()) {
        var left = next.position().left;
        var top = next.position().top;
        var i = next.hasClass("start");
        var f = next.hasClass("final");
        var label = next.stateLabel();
        text = text + '<state id="' + next.value().substring(1) + '" name="' + next.value() + '">';
        text = text + '<x>' + left + '</x>';
        text = text + '<y>' + top + '</y>';
        if (label) {
          text = text + '<label>' + label + '</label>';
        }
        if (i) {
          text = text + '<initial/>';
        }
        if (f) {
          text = text + '<final/>';
        }
        text = text + '</state>';
      }
      var edges = graph.edges();
      for (var next = edges.next(); next; next = edges.next()) {
        var fromNode = next.start().value().substring(1);
        var toNode = next.end().value().substring(1);
        var w = next.weight().split('<br>');
        for (var i = 0; i < w.length; i++) {
          text = text + '<transition>';
          text = text + '<from>' + fromNode + '</from>';
          text = text + '<to>' + toNode + '</to>';
          var wSplit = w[i].split(":");
          if (wSplit[0] === emptystring) {
            text = text + '<read/>';
          } else {
            text = text + '<read>' + wSplit[0] + '</read>';
          }
          if (wSplit[1] === emptystring) {
            text = text + '<pop/>';
          } else {
            text = text + '<pop>' + wSplit[1] + '</pop>';
          }
          if (wSplit[2] === emptystring) {
            text = text + '<push/>';
          } else {
            text = text + '<push>' + wSplit[2] + '</push>';
          }
          text = text + '</transition>';
        }
      }
      text = text + "</automaton></structure>"
      return text;
  };
  var exportConvertedPDA = function () {
    var downloadData = "text/xml;charset=utf-8," + encodeURIComponent(serializePDAToXML(builtDFA));
      $('#download').html('<a href="data:' + downloadData + '" target="_blank" download="pda.jff">Download PDA</a>');
      $('#download a')[0].click();
  };

  // interactive converting right-linear grammar to FA
  var convertToFA = function () {
    if(checkLHSVariables()){
      alert('Your production is unrestricted on the left hand side');
      return;
    }
    if (!checkRightLinear()) {
      alert('The grammar is not right-linear!');
      return;
    }
    var productions = _.filter(arr, function(x) { return x[0];});
    startParse();
    $('.jsavcontrols').hide();
    $('#completeallbutton').show();
    $(m.element).css("margin-left", "auto");
    jsav.umsg('Complete the FA.');
    // keep a map of variables to FA states
    var nodeMap = {};
    builtDFA = jsav.ds.FA({width: '90%', height: 440, layout: "automatic"});
    builtDFA.enableDragging();
    var newStates = [];     // variables
    for (var i = 0; i < productions.length; i++) {
      newStates.push(productions[i][0]);
      newStates = newStates.concat(_.filter(productions[i][2], function(x) {return variables.indexOf(x) !== -1;}));
    }
    newStates = _.uniq(newStates);
    // create FA states
    for (var i = 0; i < newStates.length; i++) {
      var n = builtDFA.addNode();
      nodeMap[newStates[i]] = n;
      if (i === 0) {
        builtDFA.makeInitial(n);
      }
      n.stateLabel(newStates[i]);
    }
    // add final state
    var f = builtDFA.addNode();
    // nodeMap[emptystring] = f;
    f.addClass("final");
    builtDFA.layout();
    selectedNode = null;

    // check if FA is finished; if it is, ask if the user wants to export the FA
    var checkDone = function () {
      var edges = builtDFA.edges();
      var tCount = 0;
      for (var next = edges.next(); next; next = edges.next()) {
        var w = next.weight().split('<br>');
        tCount = tCount + w.length;
      }
      console.log("tCount: " + tCount + " productions.length: " + productions.length);
      if (tCount === productions.length) {
        var confirmed = confirm('Finished! Export?');
        if (confirmed) {
          exportConvertedFA();
        }
      }
    };


    var completeConvertToFA = function() {
      for (var i = 0; i < productions.length; i++) {
        // if the current production is not finished yet
        if (!m.isHighlight(i)){
          var start = nodeMap[productions[i][0]];
          var rhs = productions[i][2];
          //if there is no capital letter, then go to final state
          if(variables.indexOf(rhs[rhs.length - 1]) === -1){
            var end = f;
            var w = rhs;
          } else {
            var end = nodeMap[rhs[rhs.length - 1]];
            var w = rhs.substring(0, rhs.length - 1);
          }
          m.highlight(i);
          var newEdge = builtDFA.addEdge(start, end, {weight: w});
          if (newEdge) {
            newEdge.layout();
            checkDone();
          }
        }
      }
    }

    $('#completeallbutton').click(completeConvertToFA);

    // handler for the nodes of the FA
    var convertDfaHandler = function (e) {
      // adding transitions
      this.highlight();
      if (selectedNode) {
        var t = prompt('Terminal to transition on?');
        if (t === null) {
          selectedNode.unhighlight();
          selectedNode = null;
          this.unhighlight();
          return;
        }
        var lv = selectedNode.stateLabel();
        var rv = this.stateLabel();
        // check if valid transition
        for (var i = 0; i < productions.length; i++) {
          var r = productions[i][2];
          var add = false;
          if (rv && productions[i][0] === lv && r[r.length - 1] === rv && r.substring(0, r.length - 1) === t) {
            add = true;
          }
          if (productions[i][0] === lv && this.hasClass('final') && (r === t || (r === emptystring && t === ""))) {
            add = true;
          }
          if (add) {
            m.highlight(i);
            var newEdge = builtDFA.addEdge(selectedNode, this, {weight: t});
            selectedNode.unhighlight();
            selectedNode = null;
            this.unhighlight();
            if (newEdge) {
              newEdge.layout();
              checkDone();
            }
            return;
          }
        }
        alert('That transition is not correct.');
        selectedNode.unhighlight();
        selectedNode = null;
        this.unhighlight();
      } else {
        selectedNode = this;
      }
      e.stopPropagation();
    };

    // handler for the grammar table: clicking a production will create the appropriate transition
    var convertGrammarHandler = function (index) {
      this.highlight(index);
      var l = this.value(index, 0);
      var r = this.value(index, 2);
      var nodes = builtDFA.nodes();
      if (variables.indexOf(r[r.length - 1]) === -1) {
        var newEdge = builtDFA.addEdge(nodeMap[l], f, {weight: r});
      } else {
        var newEdge = builtDFA.addEdge(nodeMap[l], nodeMap[r[r.length - 1]], {weight: r.substring(0, r.length - 1)});
      }
      if (newEdge) {
        newEdge.layout();
        checkDone();
      }
    };

    builtDFA.click(convertDfaHandler);
    m.click(convertGrammarHandler);
    $('#av').append($('#convertmovebutton'));
  };

  // interactive converting context-free grammar to NPDA
  var convertToPDA = function (event) {
    if(checkLHSVariables()){
      alert('Your production is unrestricted on the left hand side');
      return;
    }
    var productions = _.filter(arr, function(x) { return x[0];});
    startParse();
    $('.jsavcontrols').hide();
    $(m.element).css("margin-left", "auto");
    jsav.umsg('Complete the NPDA.');
    builtDFA = jsav.ds.FA({width: '90%', height: 440});
    var gWidth = builtDFA.element.width(),
        gHeight = builtDFA.element.height();
    var a = builtDFA.addNode({left: 0.17 * gWidth, top: 0.87 * gHeight}),
        b = builtDFA.addNode({left: 0.47 * gWidth, top: 0.87 * gHeight}),
        c = builtDFA.addNode({left: 0.77 * gWidth, top: 0.87 * gHeight});
    builtDFA.makeInitial(a);
    c.addClass('final');
    var startVar = productions[0][0];
    if(event.data.param1){
      convertToPDAinLL(a, b, c, productions, startVar);
    } else {
      convertToPDAinLR(a, b, c, productions, startVar);
    }
  };

  function convertToPDAinLL(a, b, c, productions, startVar) {
    builtDFA.addEdge(a, b, {weight: emptystring + ':Z:' + startVar + 'Z'});
    builtDFA.addEdge(b, c, {weight: emptystring + ':Z:' + emptystring});
    // add a transition for each terminal
    for (var i = 0; i < productions.length; i++) {
      var t = productions[i][2].split("");
      for (var j = 0; j < t.length; j++) {
        if (variables.indexOf(t[j]) === -1 && t[j] !== emptystring) {
          builtDFA.addEdge(b, b, {weight: t[j] + ':' + t[j] + ':' + emptystring});
        }
      }
    }
    var bEdge = builtDFA.getEdge(b, b);
    if (bEdge) $(bEdge._label.element[0]).css('font-size', '1.4em');
    builtDFA.layout();

    var pCount = 0;
    var labelHeight = bEdge ? $(bEdge._label.element[0]).height() : 0;
    // handler for the grammar table
    var convertGrammarHandler = function (index) {
      this.highlight(index);
      var l = this.value(index, 0);
      var r = this.value(index, 2);
      var newEdge = builtDFA.addEdge(b, b, {weight: emptystring + ':' + this.value(index, 0) + ':' + this.value(index, 2)});
      if (newEdge) {
        newEdge.layout();
        pCount++;
        // scale graph window
        if ($(newEdge._label.element[0]).offset().top < $('.jsavgraph').offset().top) {
          var h = $(".jsavgraph").height();
          var newLabelHeight = $(newEdge._label.element[0]).height();
          var graphOffset = (newLabelHeight - labelHeight) / pCount;
          $(".jsavgraph").height(h + graphOffset);
          var nodeY = $(a.element).offset().top;
          $(a.element).offset({top: nodeY + graphOffset});
          $(b.element).offset({top: nodeY + graphOffset});
          $(c.element).offset({top: nodeY + graphOffset});
          builtDFA.layout();
        }
        if (pCount === productions.length) {
          var confirmed = confirm('Finished! Export?');
          if (confirmed) {
            exportConvertedPDA();
          }
        }
      }
    };
    m.click(convertGrammarHandler);
  };

  function convertToPDAinLR(a, b, c, productions, startVar) {
    builtDFA.addEdge(a, b, {weight: emptystring + ':' + startVar + ':' + emptystring});
    builtDFA.addEdge(b, c, {weight: emptystring + ':Z:' + emptystring});
    // add a transition for each terminal
    for (var i = 0; i < productions.length; i++) {
      var t = productions[i][2].split("");
      for (var j = 0; j < t.length; j++) {
        if (variables.indexOf(t[j]) === -1 && t[j] !== emptystring) {
          builtDFA.addEdge(a, a, {weight: t[j] + ':' + emptystring + ':' + t[j]});
        }
      }
    }
    var aEdge = builtDFA.getEdge(a, a);
    $(aEdge._label.element[0]).css('font-size', '1.4em');
    builtDFA.layout();


    var pCount = 0;
    var labelHeight = $(aEdge._label.element[0]).height();
    // handler for the grammar table
    var convertGrammarHandler = function (index) {
      this.highlight(index);
      var l = this.value(index, 0);
      var r = this.value(index, 2);
      var reversed = r.split('').reverse().join('');
      var newEdge = builtDFA.addEdge(a, a, {weight: emptystring + ':' + reversed + ':' + l});
      if (newEdge) {
        newEdge.layout();
        pCount++;
        // scale graph window
        if ($(newEdge._label.element[0]).offset().top < $('.jsavgraph').offset().top) {
          var h = $(".jsavgraph").height();
          var newLabelHeight = $(newEdge._label.element[0]).height();
          var graphOffset = (newLabelHeight - labelHeight) / pCount;
          $(".jsavgraph").height(h + graphOffset);
          var nodeY = $(b.element).offset().top;
          $(a.element).offset({top: nodeY + graphOffset});
          $(b.element).offset({top: nodeY + graphOffset});
          $(c.element).offset({top: nodeY + graphOffset});
          builtDFA.layout();
        }
        if (pCount === productions.length) {
          var confirmed = confirm('Finished! Export?');
          if (confirmed) {
            exportConvertedPDA();
          }
        }
      }
    };
    m.click(convertGrammarHandler);
  };


  //=================================
  // Files

  // Saving:
  function grammarXMLText(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[character];
    });
  }

  // Function to encode grammar to XML
  function serializeGrammar() {
    var productions = _.filter(arr, function(x) { return x[0]});
    if (productions.length == 0) {
      if (multiple) {
        return "<grammar></grammar>";
      }
      else {
        return "<?xml version='1.0' encoding='UTF-8'?><structure><type>grammar</type></structure>\n";
      }
    }
    var text = "";
    if (!multiple) {
      text = text + '<?xml version="1.0" encoding="UTF-8"?>\n';
      text = text + "<structure>\n";
      text = text + "<type>grammar</type>\n"
    }
    else {
      text = text + "<grammar>\n";
    }
    for (var i = 0; i < productions.length; i++) {
      text = text + "\t\t<production>";
      text = text + "<left>" + grammarXMLText(productions[i][0]) + "</left>";
      text = text + "<right>" + grammarXMLText(productions[i][2]) + "</right>";
      text = text + "</production>\n";
    }
    if (multiple) {
      text = text + "</grammar>\n";
    }
    else {
      text = text + "</structure>"
    }
    return text;
  };

  // Function to save and download the grammar
  var saveFile = function () {
    var downloadData = "text/xml; charset=utf-8,";
    if (!multiple) {
      downloadData += encodeURIComponent(serializeGrammar());
    }
    else {
      grammars[currentExercise] = serializeGrammar();
      var data = '<?xml version="1.0" encoding="UTF-8"?><structure><type>grammar</type>';
      _.each(grammars, function(grammar) {
        data += grammar;
      });
      data += "</structure>";
      downloadData += encodeURIComponent(data);
    }
    $('#download').html('<a href="data:' + downloadData + '" target="_blank" download="grammar.jff">Download Grammar</a>');
    $('#download a')[0].click();
  };

  // Loading:
  // Function to read the loaded XML file and create the grammar
  // @param condition: whether text is of the form "<grammar>...</grammar>"
  //                  used for parsing a grammar in multiple mode
  //                  "exer": LL, BF, SLR parsing exercises
  //                  "multiple": multiple grammar editing
  var parseFile = function (text, condition) {
    var parser,
        xmlDoc,
        xmlElem;
    // Allow choosing the same file again, including after a failed import.
    $('#loadfile').val('');
    if (!condition || condition === "multiple") {
      if (window.DOMParser) {
        parser = new DOMParser();
        xmlDoc = parser.parseFromString(text, "text/xml");
      } else {
        xmlDoc = new ActiveXObject("Microsoft.XMLDOM");
        xmlDoc.async = false;
        xmlDoc.loadXML(text);
      }
      if (!xmlDoc.documentElement || xmlDoc.getElementsByTagName('parsererror').length) {
        alert('File is not valid grammar XML.');
        return;
      }
      var typeElement = xmlDoc.getElementsByTagName("type")[0];
      if (!condition && (!typeElement || typeElement.textContent.trim() !== 'grammar')) {
        alert('File does not contain a grammar.');
        return;
      }
      xmlElem = xmlDoc.getElementsByTagName("production");
    }
    else if (condition == "exer") {
      xmlElem = text.getElementsByTagName("production");
    }
    else {
      alert("unknown error");
      return;
    }

    // Validate every production before replacing the working grammar. textContent
    // also joins split text/CDATA nodes and decodes XML entities exactly once.
    var imported = [];
    for (var i = 0; i < xmlElem.length; i++) {
      var leftElement = xmlElem[i].getElementsByTagName("left")[0];
      var rightElement = xmlElem[i].getElementsByTagName("right")[0];
      if (!leftElement || !rightElement || leftElement.textContent === '') {
        alert('Each production must contain a nonempty left side and a right element.');
        return;
      }
      imported.push([leftElement.textContent, arrow, rightElement.textContent || emptystring]);
    }
    $('#firstinput').remove();
    fi = null;
    arr = imported;
    lastRow = arr.length;
    // Keep an editable blank row, including when the file has no productions.
    arr.push(["", arrow, ""]);
    m = init();
    $('.jsavmatrix').addClass("editMode");
    return;
  };

  // Function for reading the XML file
  var waitForReading = function(reader) {
    reader.onloadend = function(event) {
        var text = event.target.result;
        parseFile(text);
    }
  };
  // Function to load in an XML file
  var loadFile = function () {
    var loaded = document.getElementById('loadfile');
    var file = loaded.files[0],
        reader = new FileReader();
    if (!file) return;
    waitForReading(reader);
    reader.readAsText(file);
  };

  // Function to lay out a single column width
  function layoutColumn(mat, index) {
    var maxWidth = 100;     // default cell size
    /*for (var i = 0; i < mat._arrays.length; i++) {
        var cell = mat._arrays[i]._indices[index].element;
        if ($(cell).width() > maxWidth) {
          maxWidth = $(cell).width();
        }
    }*/
    for (var i = 0; i < mat._arrays.length; i++) {
        if (typeof mat._arrays[i]._indices[index] !== undefined){
          var cell = mat._arrays[i]._indices[index].element;
          if ($(cell).width() > maxWidth) {
          maxWidth = $(cell).width();
        }
      }
    }
    if (maxWidth > 100) {
      for (var i = 0; i < mat._arrays.length; i++) {
        var cell = mat._arrays[i]._indices[index].element;
        $(cell).find('.jsavvalue').width(maxWidth);
      }
    }
  };
  // Function to fix all table column widths
  function layoutTable(mat, index) {
    // if column index is given, does layout for that column, otherwise lays out all columns
    if (typeof index === 'undefined') {
      for (var i = 0; i < mat._arrays[0]._indices.length; i++) {
        layoutColumn(mat, i);
      }
    } else {
      layoutColumn(mat, index);
    }
    mat.layout();
  };

  /*
  Function to check if FIRST / FOLLOW sets are correct (either FIRST sets or FOLLOW sets).
  Returns a list of the incorrect variables.
  */
  function checkTable(firsts, follows) {
    var checker;
    // arrayStep can be 1 or 2
    if (arrayStep === 1) {
      checker = firsts;
    } else {
      checker = follows;
    }
    var incorrect = [];
    for (var i = 1; i < ffTable._arrays.length; i++) {
      var a = ffTable._arrays[i];
      var fvar = a.value(0);
      var fset = a.value(arrayStep);
      var check1 = checker[fvar];
      var check2 = fset.split(',');
      var inter = _.intersection(check1, check2);
      if (inter.length !== check1.length || inter.length !== check2.length) {
        incorrect.push(fvar);
      }
    }
    return incorrect
  };

  // Function to check if the SLR parse table is correct and transition
  function checkslrParseTable(parseTableDisplay, parseTable) {
    $('#firstinput').remove();
    var incorrect = false;
    for (var i = 1; i < parseTableDisplay._arrays.length; i++) {
      var ptr = parseTableDisplay._arrays[i];
      ptr.unhighlight();
      for (var j = 1; j < ptr._indices.length; j++) {
        // check conflict table first to avoid mistaken the students
        var wrongEntry = false;
        if (conflictTable[i - 1] && conflictTable[i - 1][j - 1]) {
          if (conflictTable[i - 1][j - 1].indexOf(parseTableDisplay.value(i, j)) == -1) {
            parseTableDisplay.highlight(i, j);
            incorrect = true;
            wrongEntry = true;
          }
        }
        else if (parseTable[i - 1][j - 1] !== parseTableDisplay.value(i, j)) {
          parseTableDisplay.highlight(i, j);
          incorrect = true;
          wrongEntry = true;
        }
        if (!wrongEntry) {
          parseTable[i - 1][j - 1] = parseTableDisplay.value(i, j);
        }
      }
    }
    // provide option to automatically complete the parse table
    if (incorrect) {
      var container = document.getElementById("container");
      container.scrollTop = container.scrollHeight;
      window.scrollTo(0, document.body.scrollHeight);
      var confirmed = confirm('Highlighted cells are incorrect.\nFix automatically?');
      if (confirmed) {
        for (var i = 1; i < parseTableDisplay._arrays.length; i++) {
          for (var j = 1; j < ptr._indices.length; j++) {
            var wrong = parseTableDisplay.isHighlight(i, j);
            parseTableDisplay.unhighlight(i, j);
            // when current entry is wrong && there is a conflict
            if (wrong && conflictTable[i - 1] && conflictTable[i - 1][j - 1] && conflictTable[i - 1][j - 1].length > 1) {
              // there is a conflict, either reduce-reduce or reduce-shift
              parseTableDisplay.highlight(i, j);
            }
            parseTableDisplay.value(i, j, parseTable[i - 1][j - 1]);
          }
        }
        layoutTable(parseTableDisplay);
      } else {
        return;
      }
    }
    $('#parsereadybutton').hide();
    $('#parsebutton').show();
    $temp = $('<div>').attr({"align": "center"});
    $temp.append($('#parsebutton'));
    $temp.insertBefore($('.jsavcanvas .jsavmatrix:last-child'));
    jsav.umsg("");
    $('.jsavarray').off();
  };

  // check for the correctness of parse table of LL
  var checkllParseTable = function (parseTableDisplay, parseTable) {
    $('#firstinput').remove();
    var incorrect = false;
    for (var i = 1; i < parseTableDisplay._arrays.length; i++) {
      var ptr = parseTableDisplay._arrays[i];
      ptr.unhighlight();
      for (var j = 1; j < ptr._indices.length; j++) {
        if (parseTable[i - 1][j - 1] !== parseTableDisplay.value(i, j)) {
          parseTableDisplay.highlight(i, j);
          incorrect = true;
        }
      }
    }
    // provide option to automatically complete the parse table
    if (incorrect) {
      var container = document.getElementById("container");
      container.scrollTop = container.scrollHeight;
      var confirmed = confirm('Highlighted cells are incorrect.\nFix automatically?');
      if (confirmed) {
        for (var i = 1; i < parseTableDisplay._arrays.length; i++) {
          var ptr = parseTableDisplay._arrays[i];
          ptr.unhighlight();
          for (var j = 1; j < ptr._indices.length; j++) {
            parseTableDisplay.value(i, j, parseTable[i - 1][j - 1]);
          }
        }
        layoutTable(parseTableDisplay);
      } else {
        return;
      }
    }
    $('#parsereadybutton').hide();
    $('#parsebutton').show();
    jsav.umsg("");
    $('.jsavarray').off();
  };

  // click handler for conflict resolving menu choice button
  function choiceClickHandler() {
    var $menu = $(this).parent();
    var i = $menu.attr('i');
    var j = $menu.attr('j');
    parseTable[i - 1][j - 1] = $(this).attr('value');
    parseTableDisplay.value(i, j, parseTable[i - 1][j - 1]);  // NOT WORKING
    $('.jsavmatrixtable:eq(2)').children().eq(i).children().eq(j).children().first().children().first().text(parseTable[i - 1][j - 1]);
    // I had no choice
    $menu.hide();
  }

  // click handler for the FIRST/FOLLOW table
  function firstFollowHandler(index) {
    // ignore if first row (headers)
    if (index === 0) { return; }
    var prev = this.value(index, arrayStep);
    prev = prev.replace(/,/g, "");
    // create input box
    $('#firstinput').remove();
    var createInput = "<input type='text' id='firstinput' value=" + prev + ">";
    $('body').append(createInput);
    var offset = this._arrays[index]._indices[arrayStep].element.offset();
    var topOffset = offset.top;
    var leftOffset = offset.left;
    var w = $(this._arrays[index]._indices[arrayStep].element).width();
    var fi = $('#firstinput');
    fi.offset({top: topOffset, left: leftOffset});
    fi.outerHeight($('.jsavvalue').height());
    fi.width(w);
    fi.focus();
    // finalize changes when enter key is pressed
    fi.keyup(function(event){
      if(event.keyCode == 13){
        var firstInput = $(this).val();
        firstInput = firstInput.split("");
        // read ! as lambda
        for (var i = 0; i < firstInput.length; i++) {
          if (firstInput[i] === '!') {
            firstInput[i] = emptystring;
          }
        }
        firstInput = _.uniq(firstInput).join(',');
        ffTable.value(index, arrayStep, firstInput);
        layoutTable(ffTable, arrayStep);
        fi.remove();
      }
    });
  };

  // parse table click handler for LL
  function llparseTableHandler(index, index2, e) {
    // ignore if first row or column
    if (index === 0 || index2 === 0) { return; }
    var self = this;
    var prev = this.value(index, index2);
    // create input box
    $('#firstinput').remove();
    var createInput = "<input type='text' id='firstinput' value=" + prev + ">";
    $('body').append(createInput);
    var offset = this._arrays[index]._indices[index2].element.offset();
    var topOffset = offset.top;
    var leftOffset = offset.left;
    var fi = $('#firstinput');
    fi.offset({top: topOffset, left: leftOffset});
    fi.outerHeight($('.jsavvalue').height());
    fi.width($(this._arrays[index]._indices[index2].element).width());
    fi.focus();
    // finalize changes when enter key is pressed
    fi.keyup(function(event){
      if(event.keyCode == 13){
        var firstInput = $(this).val();
        firstInput = firstInput.replace(/!/g, emptystring);
        self.value(index, index2, firstInput);
        layoutTable(self, index2);
        fi.remove();
      }
    });
  };

  // click handler for the SLR parse table
  function slrparseTableHandler(index, index2, e) {
    // ignore if first row or column
    $('#firstinput').remove();
    if (index === 0 || index2 === 0) { return; }
    if (conflictTable[index - 1] && conflictTable[index - 1][index2 - 1] && conflictTable[index - 1][index2 - 1].length > 1) {
      $('.conflictMenu').remove();
      var offsetX = e.pageX;
      var offsetY = e.pageY;
      var $chooseConflict = $("<div>", {class: "conflictMenu"});
      _.each(conflictTable[index - 1][index2 - 1], function(choice) {$chooseConflict.append("<input type='button' value='" + choice + "' class='choice'/><br>");});
      // in order to pass indices of matrix
      $chooseConflict.attr({"i": index, "j": index2});
      $chooseConflict.css({"position": "absolute", top: offsetY, left: offsetX});
      $chooseConflict.show();
      $('#container').append($chooseConflict);
      $('.choice').off('click').click(choiceClickHandler);
      return;
    }
    var self = this;
    var prev = this.value(index, index2);
    if (!prev) return;
    // create input box
    var createInput = "<input type='text' id='firstinput' value=" + prev + " onfocus='this.value = this.value;'>";
    $('body').append(createInput);
    var offset = this._arrays[index]._indices[index2].element.offset();
    var topOffset = offset.top;
    var leftOffset = offset.left;
    var fi = $('#firstinput');
    fi.offset({top: topOffset, left: leftOffset});
    fi.outerHeight($('.jsavvalue').height());
    fi.width($(this._arrays[index]._indices[index2].element).width());
    fi.focus();
    // finalize changes when enter key is pressed
    fi.keyup(function(event){
      if(event.keyCode == 13){
        var firstInput = $(this).val();
        firstInput = firstInput.replace(/!/g, emptystring);
        self.value(index, index2, firstInput);
        layoutTable(self, index2);
        fi.remove();
      }
    });
  };

  // Function to transition from editing FIRST sets to editing FOLLOW sets
  function continueToFollow(firsts, follows) {
    $('#firstinput').remove();
    var incorrect = checkTable(firsts, follows);
    // provide option to complete the FIRST sets automatically
    if (incorrect.length > 0) {
      var confirmed = confirm('The following sets are incorrect: ' + incorrect + '.\nFix automatically?');
      if (confirmed) {
        for (var i = 1; i < ffTable._arrays.length; i++) {
          var a = ffTable._arrays[i].value(0);
          ffTable.value(i, 1, firsts[a]);
        }
        layoutTable(ffTable);
      } else {
        return false;
      }
    }
    $(ffTable.element).off();
    $('#followbutton').hide();
    jsav.umsg('Define FOLLOW sets. $ is the end of string character.');
    arrayStep = 2;
    ffTable.click(firstFollowHandler);
    return true;
  };

  function bruteForceParse() {
    openBruteForceParser('BFParse.html');
  }

  function cykParse() {
    var productions = _.map(_.filter(arr, function(x) { return x[0]; }), function(x) { return x.slice(); });
    var error = CYK.validate(productions);
    if (error) {
      alert(error);
      return;
    }
    localStorage.setItem('cykGrammar', JSON.stringify(productions));
    var editorScript = document.querySelector('script[src$="grammarEditor.js"]');
    window.open(new URL('CYKParser.html', editorScript.src).href);
  }

  //=================================
  // Buttons for editing the SLR DFA
  $('#finalbutton').click(function() {
    $('.jsavgraph').removeClass('builddfa');
    $('.jsavgraph').addClass('addfinals');
    jsav.umsg('Click a node to toggle final state.');
  });
  $('#gotobutton').click(function() {
    $('.jsavgraph').removeClass('addfinals');
    $('.jsavgraph').addClass('builddfa');
    jsav.umsg('Build the DFA: Click a state.');
  });
  //=================================
  // Button for exiting a proof (parsing or transformation)
  $('#backbutton').click(function () {
    if (parseTree) {
      parseTree.clear();
      jsav.clear();
      jsav = new JSAV("av");
    }
    if (derivationTable) { derivationTable.clear();}
    if (ffTable) { ffTable.clear();}
    parseTable = [];
    $('.conflictMenu').remove();
    if (parseTableDisplay) { parseTableDisplay.clear();}
    if (modelDFA) { modelDFA.clear();}
    if (builtDFA) { builtDFA.clear();}
    if (tGrammar) { tGrammar.clear();}
    if (backup) {
      arr = _.map(backup.split(','), function(x) {
        var d = x.split(arrow);
        d.splice(1, 0, arrow);
        return d;
      });
      lastRow = arr.length;
      arr.push(["", arrow, ""]);
      backup = null;
    }
    $('.jsavcanvas').height("auto");
    $('#movebutton').off();
    $('#finalbutton').off();
    $('#gotobutton').off();
    $('#dfabuttons').hide();
    $('#convertmovebutton').off();
    $('#convertmovebutton').hide();
    m = init();
    $('#firstinput').remove();
    $('#temp').remove();
    jsav.umsg('');
    $('button').show();
    $('#transformbutton').show();
    $('.jsavcontrols').hide();
    $('#backbutton').hide();
    $('.parsingbutton').off();
    $('.parsingbutton').hide();
    $('#completeallbutton').hide();
    $('#files').show();
    $(m.element).css("margin-left", "auto");
    $('.jsavmatrix').addClass("editMode");
  });
  $('#helpbutton').click(displayHelp);
  $('#editbutton').click(editMode);
  $('#deletebutton').click(deleteMode);
  $('#addrowbutton').click(addrowMode);
  $('#bfpbutton').click(bruteForceParse);
  $('#ucpbutton').click(function () { openBruteForceParser('UserControlParse.html'); });
  $('#mbfpbutton').click(mbfParse);
  $('#llbutton').click(llParse);
  $('#slrbutton').click(slrParse);
  $('#cykbutton').click(cykParse);
  $('#transformbutton').click(transformGrammar);
  // Exercises opt in on their outer <body>; student pages never receive the
  // command by default. Explicit false also disables it in the standalone editor.
  if (automaticTransformAllowed()) {
    if (!$('#autoTransformButton').length) {
      $('<button>', {type: 'button', id: 'autoTransformButton', class: 'function',
        text: 'Transform Grammar Automatically'}).insertAfter('#addrowbutton');
    }
    $('#autoTransformButton').on('click', automaticallyTransformGrammar);
  } else {
    $('#autoTransformButton').prop('hidden', true).prop('disabled', true);
  }
  $('#transformbutton,#bfpbutton,#mbfpbutton,#ucpbutton,#llbutton,#slrbutton,#cykbutton,' +
    '#convertRLGbutton,#convertCFGbuttonLL,#convertCFGbuttonLR,#clearbutton,#multipleButton,#addExerciseButton')
    .on('click.automaticTransform', clearAutomaticRestore);
  $('#loadfile').on('change.automaticTransform', clearAutomaticRestore);
  $('#exerciseLinks').on('click.automaticTransform', 'a', clearAutomaticRestore);
  $('#loadfile').on('change', loadFile);
  $('#savefile').click(saveFile);
  $('#convertRLGbutton').click(convertToFA);
  $('#convertCFGbuttonLL').click({param1: true}, convertToPDA);
  $('#convertCFGbuttonLR').click({param1: false}, convertToPDA);
  $('#multipleButton').click(toggleMultiple);
  $('#addExerciseButton').click(addExercise);
  $('#identifybutton').click(identifyGrammar);
  $('#clearbutton').click(clearAll);

  $('#completeallbutton').hide();

  $(document).click(defocus);
  $(document).keyup(function(e) {
    if (e.keyCode == 27) {
      $('#firstinput').remove();
      fi = null;
    }
  });

  function onLoadHandler() {
    $('#loadFile').hide();
    $('#saveFile').hide();
    $('#backbutton').hide();
    $('.multiple').hide();
    $('#addExerciseButton').hide();
    if (type == "editor") {
      m = init();
      $('.jsavmatrix').addClass("editMode");
      return;
    }
    if (type == "grammarexercise") {
      var exerciseLocation = getExerciseLocation();
		  m = init();
  		exerController = new GrammarExerciseController(jsav, m, exerciseLocation, "json");
      exerController.load(function () {

        $('.jsavmatrix').addClass("editMode");

        var exercise = jsav.flexercise(modelSolution, initializeGrammarExercise,
          { feedback: "atend", grader: "finalStep", controls: $(".jsavexercisecontrols"), exerciseController: exerController });
        exercise.reset();
      });

    }
    else if (type == "transformation") {//grammar transformation exercise
      var exerciseLocation = getExerciseLocation();
      //var exercisePath = (exerciseLocation == null)? "../exercises/Sheet_6/sheet6P3_4_5.json": exerciseLocation;
  		exerController = new GrammarExerciseController(jsav, m, exerciseLocation, "json");
      exerController.load(function () {
        var exercise = jsav.flexercise(modelSolution, initializeTransformationExercise,
          { feedback: "atend", grader: "finalStep", controls: $(".jsavexercisecontrols"), exerciseController: exerController });
        exercise.reset();
        $('.jsavmatrix').addClass("editMode");
      });

    }
    else{//this part loads a grammar from xml file. We may use it when we need to provide an exercise that requires loading grammars
      $.ajax({
        //        url: "./exercises/grammarTests.jff",
        // The above file does not exist, try this one
        url: "./exercises/grammarTests.xml",
        dataType: 'xml',
        async: true,
        success: function(data) {
          grammars = data.getElementsByTagName("grammar");
          initQuestionLinks();
          updateExercise(0);
          switch (type) {
          case "bf":
            bfParse();
            break;
          case "ll":
            llParse();
            break;
          case "slr":
            slrParse();
            break;
          default:
            break;
          }
          m = init();
          $('.jsavmatrix').addClass("editMode");
        }
      });
    }
  }

  function initQuestionLinks() {
    $("#exerciseLinks").html("");
    //not from localStorage but from XML file
    if (grammars) {
      for (i = 0; i < grammars.length; i++) {
        $("#exerciseLinks").append("<a href='#' id='" + i + "' class='links'>" + (i + 1) + "</a>");
      }
      $('.links').click(toExercise);
    }
  }

  function updateQuestionLinks() {
    $(".links").removeClass("currentExercise");
    $("#" + currentExercise).addClass("currentExercise");
  }

  function updateExercise(index) {
    currentExercise = index;
    if (multiple) {
      parseFile(grammars[index], "multiple");
    }
    else {
      parseFile(grammars[index], "exer");
    }
    updateQuestionLinks();
  }

  function toExercise() {
    $('#firstinput').remove();
    grammars[currentExercise] = serializeGrammar();
    var index = $(this).attr('id');
    updateExercise(index);
  }

  function toggleMultiple() {
    multiple = !multiple;
    if (multiple) {
      $('#addExerciseButton').show();
      $('#loadfile').hide();
      $('.multiple').show();
      $('#firstinput').remove();
      grammars = [];
      grammars.push(serializeGrammar());
      initQuestionLinks();
      updateQuestionLinks();
    }
    else {
      $('.multiple').hide();
      $('#addExerciseButton').hide();
      $('#loadfile').show();
    }
  }

  function addExercise() {
    grammars.push("<grammar></grammar>");
    initQuestionLinks();
    updateQuestionLinks();
  }

  onLoadHandler();
  // Standalone editors do not load the optional Canvas progress helpers.
  if (typeof window.inCanvas === "function" && window.inCanvas()) {
    initGraphFromServer();
  }

  /////////////////////////////////////////////////////////////////////////
  /////////////////////////////////////////////////////////////////////////

  function displayHelp(){
    window.open("GrammarHelp.html", "helpwindow");
  }

  function isRegularGrammar(){
    return (checkRightLinear() || checkLeftLinear());
  }

  function checkLeftLinear(){
    var productions = _.filter(arr, function(x) { return x[0]});
    for (var i = 0; i < productions.length; i++) {
      //r is the RHS
      var r = productions[i][2];
      for (var j = 0; j < r.length; j++) {
        if (variables.indexOf(r[j]) !== -1 && j !== 0) {
          return false;
        }
      }
    }
    return true;
  }

  function isContextFreeGrammar(){
    var productions = _.filter(arr, function(x) { return x[0]});
    for (var i = 0; i < productions.length; i++) {
      var lhs = productions[i][0];
      if (lhs.length !== 1 || variables.indexOf(lhs) === -1) {
        return false;
      }
    }
    return true;
  }


  function checkLHSVariables(){
    //check if there is more than one variable on the LHS
    var productions = _.filter(arr, function(x) { return x[0]});
    for (var i = 0; i < productions.length; i++) {
      var lhs = productions[i][0];
      if (lhs.length !== 1) {
        return true;
      } else if (variables.indexOf(lhs) === -1){
        return true;
      }
    }
    return false;
  }

  function clearAll(){
    window.location.href = "";
  }

  function identifyGrammar() {

    //Check if there is more than one variable on the LHS, if so it is an unrestricted grammar.
    if(checkLHSVariables()){
      alert('This grammar is an unrestricted grammar');
      return;
    }

    // e.g. S->a could be both
    if(checkLeftLinear() && checkRightLinear()){
      alert('This grammar is both left-linear and right-linear (Regular Grammar and Context-Free Grammar)');
      return;
    }

    if(checkLeftLinear()) {
      alert('This grammar is a left-linear Grammar (Regular Grammar and Context-Free Grammar)');
      return;
    }

    if(checkRightLinear()) {
      alert('This grammar is a right-linear Grammar (Regular Grammar and Context-Free Grammar)');
      return;
    }

    if(isContextFreeGrammar()){
      alert('This grammar is a Context-Free Grammar');
      return;
    }
  }
});
