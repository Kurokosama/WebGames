//=============================================================================
// Klotski (華容道) resource program
//
// 08/12/2013 - create by Simon Hung
//=============================================================================

//==================
// global variable 
//==================
var gTxtMsg;
var images = {};
var noAudio = 0; //no audio support
var preload; //preload resource object

//============
// resource 
//============
var twTextMsg = {
	//play mode:
	GameMode: "遊戲模式",
	DemoMode: "示範模式",
	EditMode: "編輯模式",
	EditModeMsg: "自建關卡, 供遊戲模式使用.",

	//board info
	BestScore: "最佳成績: ", 
	Step: "步",
	Steps: "步",
	Hints: "提示",
	OptimalSolution: "最少步數: ",
	Source: "來源: ",
	Level: "第%l關",
	LevelOfUrl: "%u 的 %l",
	AliasName: "別名: ", //8/21/2013
	Creator: "提供者: ",
	userCreator: "使用者自定",

	//edit mode :
	Good: "檢測OK",
	Exist: "此關已存在",
	Flip: "左右相反",
	SameAs: "與 '%s' 相同.",
	Error: "錯誤",
	NoSolution: "無解 !",
	ZeroStep: "不需要移動 !",
	TooManyItem: "自定關太多",
	RemoveSome: "請移除一些自定關，才能加入新關！",
	SaveSuccess: "儲存完成",
	NewLevel: "新自定關: ",
	PlayItNow: "現在要玩此關嗎 ?",
	
	//tabs name:
	Classic: "  經典",
	User: "  自定",
	UserLevel: "自定-"
}

var enTextMsg = {
	//play mode:
	GameMode: "GAME Mode",
	DemoMode: "DEMO Mode",
	EditMode: "EDIT Mode",	
	EditModeMsg: "Create your own level for GAME Mode to play it.",

	//board info
	BestScore: "Best Score: ", 
	Step: "move",
	Steps: "moves",
	Hints: "hints",
	OptimalSolution: "Optimal Solution: ",
	Source: "Source: ",
	Level: "level %l",
	LevelOfUrl: "%l of %u",
	AliasName: "Alias: ", //8/21/2013
	Creator: "Creator: ",
	userCreator: "user",

	//edit mode :
	Good: "Good",
	Exist: "Already Exist",
	Flip: "flip",
	SameAs: "Same as '%s' .",
	Error: "Error",
	NoSolution: "No Solution !",
	ZeroStep: "Don't need to move !",
	TooManyItem: "Too Many Items",
	RemoveSome: "Please remove some items for add new one !",
	SaveSuccess: "Save Succesful",
	NewLevel: "New Level: ", 
	PlayItNow: "Do you want to play it now ?",
	
	//tabs name:
	Classic: "Classic",
	User: "  User",
	UserLevel: "User-"
}

var audioSource = {
	title:      'audio/title', 
	woodHit:    'audio/woodhit',
	happyPass: 	'audio/pass',
	stamp:      'audio/stamp',
	good:       'audio/good',
	exist:	    'audio/exist',
	error:      'audio/error',
	success:    'audio/success'
}

var imageSource = {
// for title
	title: 'image/klotski.png',
	
// for board & block
	board:  'image/board1.jpg',
	block1: 'image/block1.jpg',
	block2: 'image/block2.jpg',
	block3: 'image/block3.jpg',
	block4: 'image/block4.jpg',
	
//for function button
	select0: 'image/select0.png',	
	select1: 'image/select1.png',
	info0: 'image/info0.png',	
	info1: 'image/info1.png',
	volume0: 'image/volume00.png',
	volume1: 'image/volume01.png',
	//game <--> edit mode, switch	
	edit:    'image/edit.png',
	game:    'image/game.png',
	
//for pass level dialog
	replayLevel: 'image/return.png',
	nextLevel:   'image/nextLevel.png',
	highScore:   'image/bestScore00.png',
	
//for play mode button
	reset0: 'image/reset00.png',
	reset1: 'image/reset11.png',
	undo0:  'image/undo00.png',
	undo1:  'image/undo11.png',
	redo0:  'image/redo00.png',
	redo1:  'image/redo11.png',
	hints0: 'image/hints00.png',
	hints1: 'image/hints11.png',
	
//for demo mode button
	first0: 'image/first00.png',
	first1: 'image/first01.png',
	back0:  'image/backward00.png',
	back1:  'image/backward01.png',
	play0: 	'image/play00.png', //play mode
	play1: 	'image/play01.png', //stop mode
	play2: 	'image/play02.png', //gray mode
	next0:  'image/forward00.png',
	next1:  'image/forward01.png',
	last0:  'image/last00.png',
	last1:  'image/last01.png',

//for edit mode button	
	test0:  'image/test00.png', 
	test1:  'image/test01.png', 
	save0:  'image/save00.png', 
	save1:  'image/save01.png', 
	
//for game mode
	demoMode0:   'image/demoMode00.png',
	demoMode1:   'image/demoMode01.png',
	gameMode0:   'image/gameMode00.png',
	gameMode1:   'image/gameMode01.png',
	
//for msg dialog
	yes: 'image/yes.png',
	no:  'image/no.png',
	ok:	 'image/yes.png'
}

function setTxtMsg()
{
	var sysLang = getSystemLanguage();

	//if(sysLang == "zh-tw" || sysLang == "zh-hk") { //tranditional chinese
	if(sysLang.indexOf("zh-") >= 0) { //all chinese
		gTxtMsg = twTextMsg;
		imageSource.demoMode0 = 'image/demoMode10.png';
		imageSource.demoMode1 = 'image/demoMode11.png';
		imageSource.gameMode0 = 'image/gameMode10.png';
		imageSource.gameMode1 = 'image/gameMode11.png';
		imageSource.save0 = 'image/save10.png';
		imageSource.save1 = 'image/save11.png'; 
		imageSource.highScore = 'image/bestScore01.png';
	} else {
		gTxtMsg = enTextMsg;
	}
}

//======================
// get system language
//======================
function getSystemLanguage()
{
	var lang = window.navigator.userLanguage || window.navigator.language;
	return lang.toLowerCase();
}

//----------------------------------------------------------------------------------------
// reference: http://www.html5canvastutorials.com/tutorials/html5-canvas-image-loader/
//            Change load audio by PreloadJS & SoundJS, 09/07/2017
//----------------------------------------------------------------------------------------
//=======================
// (1) set text message
// (2) load audio
// (3) load images
// (4) callback
//=======================
function loadResource(callback)
{
	setTxtMsg();
	audioPreload(callback);
}

var audioSource = [
//audio
	{ id: "startup",   src: "audio/title.ogg"},
	{ id: "woodHit",   src: "audio/woodhit.ogg"},
	{ id: "happyPass", src: "audio/pass.ogg"},
	{ id: "stamp",     src: "audio/stamp.ogg"},
	{ id: "good",      src: "audio/good.ogg"},
	{ id: "exist",     src: "audio/exist.ogg"},
	{ id: "error",     src: "audio/error.ogg"},
	{ id: "success",   src: "audio/success.ogg"}
];

function audioPreload(callback)
{
	preload = new createjs.LoadQueue(true);
	createjs.Sound.alternateExtensions = ["mp3"];
	preload.installPlugin(createjs.Sound);
	preload.on("error", handleFileError);
	//preload.on("progress", handleProgress);
	preload.on("complete", handleComplete);

	preload.loadManifest(audioSource);

	function handleFileError(event) 
	{
		console.log("error", event);
	}

	function handleComplete(event) 
	{
		imagePreload(callback); 
	}
}

// Bottom-menu / playback button sprites are baked onto a light wood texture
// with pale gray/white/yellow glyphs, which makes them nearly unreadable on
// the wood. Repaint those sprites at load time: dark espresso wood background
// with cream / gold glyphs, preserving the original shapes and pixel edges.
var highContrastPatternKeys = {
	reset0: true, reset1: true, undo0: true, undo1: true,
	redo0: true, redo1: true, hints0: true, hints1: true,
	demoMode0: true, demoMode1: true, gameMode0: true, gameMode1: true,
	first0: true, first1: true, back0: true, back1: true,
	play0: true, play1: true, play2: true,
	next0: true, next1: true, last0: true, last1: true,
	test0: true, test1: true, save0: true, save1: true
};

function enhanceButtonImage(img)
{
	try {
		var c = document.createElement('canvas');
		c.width = img.naturalWidth || img.width;
		c.height = img.naturalHeight || img.height;
		if (!c.width || !c.height) return img;
		var g = c.getContext('2d');
		if (!g) return img;
		g.drawImage(img, 0, 0);
		var data = g.getImageData(0, 0, c.width, c.height);
		var d = data.data;
		for (var i = 0; i < d.length; i += 4) {
			var r = d[i], gg = d[i + 1], b = d[i + 2];
			var mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
			var isNeutral = (mx - mn) <= 32 && mx >= 90;
			var isYellow = r >= 235 && gg >= 225 && b <= 120;
			if (isNeutral) {
				// disabled gray -> warm cream, enabled white -> near-white
				var t = Math.max(0, Math.min(1, ((0.299 * r + 0.587 * gg + 0.114 * b) - 190) / 65));
				d[i]     = Math.round(214 + (255 - 214) * t);
				d[i + 1] = Math.round(203 + (248 - 203) * t);
				d[i + 2] = Math.round(184 + (234 - 184) * t);
			} else if (isYellow) {
				d[i] = 255; d[i + 1] = 216; d[i + 2] = 77;
			} else {
				// wood grain -> dark espresso retaining the grain shading
				var l = (0.299 * r + 0.587 * gg + 0.114 * b) / 255;
				var k = Math.max(0, Math.min(1, (l - 0.40) / 0.42));
				d[i]     = Math.round(42 + 56 * k);
				d[i + 1] = Math.round(28 + 40 * k);
				d[i + 2] = Math.round(17 + 31 * k);
			}
		}
		g.putImageData(data, 0, 0);
		var out = new Image();
		out.src = c.toDataURL('image/png');
		return out;
	} catch (e) {
		return img;
	}
}

function imagePreload(callback) 
{
	var loadedFiles = 0;
	var totalFiles = 0;
	
	// get num of image sources
	for(var src in imageSource) {
		totalFiles++;
	}

	debug("image totalFiles = " + (totalFiles));
	
	//preload image source
	for(var src in imageSource) {
		(function(key) {
			var img = new Image();
			var finished = false;
			function done() {
				if (finished) return;
				finished = true;
				debug("image loadedFiles = " + (loadedFiles+1));
				if(++loadedFiles >= totalFiles) {
					if(callback != null) callback();
				}
			}
			img.onload = function() {
				if (highContrastPatternKeys[key]) {
					var enhanced = enhanceButtonImage(img);
					if (enhanced !== img) {
						images[key] = enhanced;
						enhanced.onload = done;
						enhanced.onerror = done;
						if (enhanced.complete && enhanced.naturalWidth) done();
						return;
					}
				}
				images[key] = img;
				done();
			};
			img.onerror = function() {
				images[key] = img;
				done();
			};
			images[key] = img;
			img.src = imageSource[key];
		})(src);
	}
}

function soundPlay(name)
{
	if(!volumeState) return;
	return createjs.Sound.play(name);
}

function audioPlayStartup()
{
	soundPlay("startup");
}

function audioPlayWoodHit()
{
	soundPlay("woodHit");
}

function audioPlayHappyPass()
{
	soundPlay("happyPass");
}

function audioPlayGood()
{
	soundPlay("good");
}

function audioPlayExist()
{
	soundPlay("exist");
}

function audioPlayError()
{
	soundPlay("error");
}

function audioPlaySuccess()
{
	soundPlay("success");
}

function audioPlayStamp()
{
	soundPlay("stamp");
}
