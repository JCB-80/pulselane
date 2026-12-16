const assert = require('node:assert/strict');
const {bindSongPicker} = require('../src/ui/SongPicker.ts');

// Exercise a single poster in isolation, including hosts predating pointer events.
for (const pointer of [true, false]) {
  global.window = {PointerEvent:pointer};
  const poster = Object.assign(new EventTarget(), {
    isConnected:true, dataset:{}, closest:()=>null, removeAttribute(){},
    style:{setProperty(){}, removeProperty(){}}
  });
  const changes = [];
  bindSongPicker(poster, step => changes.push(step));

  const emit = (kind, x, y=0) => {
    const pt = {clientX:x,clientY:y,identifier:4};
    const event = new Event((pointer ? 'pointer' : 'touch') + kind);
    poster.dispatchEvent(Object.assign(event,pt,{
      isPrimary:true, button:0, pointerId:4, touches:[pt], changedTouches:[pt]
    }));
  };
  const start = () => emit(pointer ? 'down' : 'start',100);
  const release = x => emit(pointer ? 'up' : 'end',x);
  start(); release(87);
  start(); emit('move',94,80); release(5);
  start(); emit('cancel',40); release(15);
  assert.deepEqual(changes,[]);
  start(); emit('move',65); release(34);
  start(); release(190);
  poster.isConnected = false;
  start(); release(10);
  assert.deepEqual(changes,[1,-1]);
  console.log(pointer ? 'Pointer' : 'Touch','song selection, cancellation and stale poster passed');
}
