import test from 'node:test';
import assert from 'node:assert/strict';
import {creativeContext} from '../core/creative-context.mjs';
import {applyChatTurn} from '../integrations/forge-board/chat-state.mjs';

test('a rejected image is excluded from the next visual brief without changing approved choices',()=>{
  const board={boardId:'sample',revision:0,nodes:[],options:[],briefConfirmed:true,
    languagePreference:'auto',answers:{direction:'西部',art:'写实',camera:'斜俯视'}};
  const state=applyChatTurn(board,{revision:0,requestId:'reject',action:'discuss',text:'这张图跑偏了',rejectedVisual:'unrelated.png'});
  assert.deepEqual(creativeContext(state,'game-art').rejectedVisuals,['unrelated.png']);
  assert.deepEqual(state.answers,board.answers);
  assert.match(creativeContext(state,'product-diagram').renderInstructions,/Exclude game concept imagery/);
  assert.throws(()=>creativeContext({...state,briefConfirmed:false},'game-art'));
});

test('a confirmed board passes its canonical decisions and native canvas to both visual workflows', () => {
  const board = {
    boardId: 'board-one', threadId: 'thread-one', briefConfirmed: true, languagePreference: 'auto',
    rejectedVisuals: ['discarded-sketch.png'],
    answers: {direction: '暗黑奇幻＋西部＋黑色侦探', art: '写实', camera: '45° 斜俯视＋自由环绕'}
  };
  for (const purpose of ['product-diagram', 'game-art']) {
    const context = creativeContext(board, purpose);
    const handoff = context.collaborationBrief;
    assert.equal(handoff.surface, 'native-free-canvas');
    assert.equal(handoff.threadId, board.threadId);
    assert.deepEqual(context.decisions, board.answers);
    assert.deepEqual(handoff.confirmedDecisions, context.decisions);
    assert.deepEqual(handoff.rejectedVisuals, board.rejectedVisuals);
    assert.equal(context.languagePreference, 'auto');
  }
});

test('a fresh thread stays in chat and inherits no decisions or rejections from another board', () => {
  const previous = {
    boardId: 'old', threadId: 'thread-old', briefConfirmed: true, languagePreference: 'zh-Hans',
    answers: {art: '写实'}, rejectedVisuals: ['wrong-location.png']
  };
  const fresh = {
    boardId: 'new', threadId: 'thread-new', briefConfirmed: false, languagePreference: 'en',
    answers: {direction: 'Cozy fantasy'}
  };
  const oldView = creativeContext(previous, 'product-diagram');
  const newView = creativeContext(fresh, 'product-diagram');
  assert.equal(newView.collaborationBrief.surface, 'codex-chat');
  assert.equal(newView.collaborationBrief.threadId, 'thread-new');
  assert.deepEqual(newView.collaborationBrief.confirmedDecisions, fresh.answers);
  assert.deepEqual(newView.collaborationBrief.rejectedVisuals, []);
  assert.equal(newView.languagePreference, 'en');
  assert.deepEqual(oldView.collaborationBrief.rejectedVisuals, previous.rejectedVisuals);
  assert.equal(oldView.collaborationBrief.surface, 'native-free-canvas');
});
