// Public Format 4 source, before expressions are lowered or training generates rules.
// This table drives the copyable field index and the diagnostic walk. Plan-only
// operators and generated fields never become authoring suggestions.
const textFields=keys=>Object.fromEntries(keys.split(" ").map(k=>[k,"text"]));
const rule={when:"expr",record:"text",points:"expr",to:"expr",do:"[action]",go:"expr",saveCall:"bool",feedback:"text",rep:"text"};
const laneRule={record:"text",points:"int",go:"!text",rep:"text"};
const court={layout:"!layout",lanes:"![lane]",rows:"!{text}",instructions:"!text",guide:"guide",scenarios:"[scenario]",illustration:"illustration"};
const shared={memory:"{memory}",derive:"{expr}",constants:"{[text]}",timers:"{timer}",zones:"{[text]}",initialOwners:"{text}"};
const integer={type:"!text",label:"!text",min:"!int",max:"!int",default:"!int",unit:"text",pace:"[int]",when:"visibility"};

export const actions={
  add:{by:"!expr"},set:{value:"!expr"},pick:{from:"!expr",exclude:"expr"},
  append:{value:"!expr"},appendPick:{from:"!expr"},permute:{from:"!expr",shuffle:"!expr"},
  update:{},awardMs:{},forEach:{do:"![action]"},clear:{},
  claim:{owner:"!text",lockMs:"!expr",alternate:"bool"},
  arm:{key:"expr",pickFrom:"expr",ifFull:"!text",ms:"!expr"},cancel:{key:"!expr"},trim:{key:"!expr",ms:"!expr"}
};
const actionValue={update:"{expr}",awardMs:"expr",forEach:"expr"};
export const forms={
  root:{version:"!int",name:"!text",scope:"!text",...court,tags:"tags",practice:"practice",presentation:"presentation"},
  rules:{settings:"{setting}",match:"!match",start:"!text",states:"!{state}",scoreboard:"!board"},
  shared:{controls:"{text}",...shared},
  guide:textFields("summary players objective overview setup equipment briefing example scoring coaching variation adaptation"),
  tags:{general:"bool",designedFor:"[text]",alsoFor:"[text]",skills:"[text]",audience:"[text]",equipment:"[text]",format:"text",intensity:"text",supervision:"text"},
  layout:{unit:"!text",width:"!int",depth:"!int",mount:"!text",spacing:"text",positions:"!{xy}",markers:"{marker}",routes:"[route]"},
  marker:{kind:"!text",label:"!text",at:"!xy",face:"text"},
  route:{kind:"!text",from:"!endpoint",to:"!endpoint",via:"xy"},
  lane:{id:"!text",pods:"![text]",groups:"{[text]}"},
  illustration:{background:"text",ink:"text",court:"text",lights:"{text}",players:"[xy]",paths:"[path]"},
  path:{from:"!endpoint",to:"!endpoint",via:"xy",arrow:"bool"},
  practice:{maxPlayers:"!int",kind:"text",partners:"bool",startPod:"text",variants:"[variant]",rotation:"rotation",metric:"text",group:"group"},
  group:{min:"!int",default:"!int",setting:"text"},
  rotation:{rounds:"!expr",starts:"![text]"},
  variant:{...court,ready:"text",scenarios:"![scenario]",parallel:"bool",states:"{state}",...shared},
  booleanSetting:{type:"!text",label:"!text",default:"!bool",when:"visibility"},
  choiceSetting:{type:"!text",label:"!text",default:"!text",options:"![option]",when:"visibility"},
  option:{value:"!text",label:"!text"},
  visibility:{key:"!text",eq:"scalar",gt:"int"},
  integerSetting:integer,
  msSetting:{...integer,intervals:"int",addedTo:"text"},
  station:{count:"text",boundary:"text",repeat:"text",ready:"text",wait:"text"},
  match:{station:"station",before:"text",after:"text",durationSeconds:"expr",palette:"palette",tapFeedback:"bool",pulseChoices:"bool",litOnly:"bool",timeBank:"timeBank",repSet:"repSet",deadlines:"text",grading:"grading"},
  palette:textFields("target avoid attention instruction special emphasis"),
  timeBank:{capSeconds:"!int",limitSeconds:"!int"},
  repSet:{fixed:"!text",count:"!text",home:"text",accuracy:"bool",routes:"[[text]]"},
  grading:{enabled:"!text",counter:"!text",scoredOnly:"[text]",practiceOnly:"[text]"},
  timer:{keys:"!text",limit:"!int"},
  integerMemory:{type:"!text",initial:"!expr",min:"!int",max:"!int",public:"bool"},
  podMemory:{type:"!text",initial:"!text"},
  listMemory:{type:"!text",initial:"![text]",maxLength:"!int"},
  draw:{from:"!expr",as:"![text]",exclude:"expr",weights:"[int]",counts:"[int]",noRepeat:"expr"},
  rangeDraw:{range:"![int]",step:"int",as:"![text]"},
  range:{range:"![int]",step:"int"},
  laneState:{instruction:"text",rep:"text",draw:"![draw]",lights:"![laneLight]",on:"![laneTap]",after:"[laneDelay]"},
  laneLight:{pods:"!text",color:"!text",mode:"text",effect:"text"},
  laneTap:{event:"!text",when:"expr",...laneRule},
  laneDelay:{ms:"!delay",...laneRule,record:"!text"},
  pause:{instruction:"text",after:"![transition]"},
  transition:{ms:"!delay",go:"!text"},
  matchState:{ready:"bool",instruction:"text",rep:"text",draw:"[draw]",enter:"[action]",lights:"[light]",on:"[on]",after:"[after]",showTimer:"bool"},
  cueState:{cue:"!text",instruction:"text",after:"![transition]"},
  light:{pods:"!expr",color:"!expr",when:"expr",each:"expr",effect:"text",timer:"text",timerKey:"text"},
  on:{event:"!text",...rule},
  undo:{event:"!text",undoCall:"!bool"},
  after:{ms:"!delay",...rule},
  ...Object.fromEntries(Object.entries(actions).map(([op,args])=>[op,{[op]:"!"+(actionValue[op]??"text"),...args,when:"expr"}])),
  laneBoard:{show:"![text]",rankBy:"text"},
  matchBoard:{show:"![text]",rankBy:"text",extra:"{expr}",labels:"{text}",multipliers:"{expr}"},
  presentation:{primary:"text",accent:"text",rival:"text",goal:"goal",liveOnly:"[text]",spotlight:"text",bankStates:"[text]",lives:"text",progress:"progress",streakEvery:"int",sounds:"{text}"},
  goal:{metric:"!text",min:"!expr",unless:"text"},
  progress:{metric:"!text",total:"!expr"},
  scenario:{name:"!text",demo:"bool",settings:"values",choices:"[choice]",steps:"![step]"},
  step:{ms:"int",tap:"text",coach:"text",afterMs:"int",caption:"text",move:"{xy}",expect:"expect"},
  expect:{heldMs:"{int}",lit:"[text]",colors:"{text}",phase:"text",state:"text",points:"{int}",extra:"{choice}",lanes:"{text}"},
  training:{type:"!text",defaults:"values",score:"text",pair:"bool",turns:"bool",teams:"bool",unit:"text",mode:"text"}
};

export const trainingOptions={race:["score"],watch:["pair","turns"],count:["pair","teams","unit"],signals:["mode"],interval:[],pace:[],pool:[],quick:[]};
export const trainingVariant={...court,instructions:"text",scenarios:"![scenario]"};
export const trainingPractice={maxPlayers:"!int",kind:"text",variants:"[variant]"};
export const turnsPractice={maxPlayers:"!int",startPod:"!text"};
// Reuse these closed key sets in execution-plan validation. Conditional
// subsets (e.g. only one timer source) remain explicit in their validators.
const keys=Object.fromEntries(Object.entries(forms).map(([name,form])=>[name,Object.freeze(Object.keys(form))]));
export const fieldNames=form=>keys[form];
