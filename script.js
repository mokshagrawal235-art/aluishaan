// --- ALU logic + UI wiring ---
// Ensure the script runs after DOM loaded
document.addEventListener('DOMContentLoaded', () => {
  // UI elements
  const inputA = document.getElementById('inputA');
  const inputB = document.getElementById('inputB');
  const operation = document.getElementById('operation');
  const runBtn = document.getElementById('runBtn');
  const clearBtn = document.getElementById('clearBtn');
  const msg = document.getElementById('message');
  const resultBinary = document.getElementById('resultBinary');
  const resultDecimal = document.getElementById('resultDecimal');
  const resultHex = document.getElementById('resultHex');
  const flagC = document.getElementById('flagC');
  const flagZ = document.getElementById('flagZ');
  const flagS = document.getElementById('flagS');
  const flagO = document.getElementById('flagO');
  const traceEl = document.getElementById('trace');
  const shiftAmount = document.getElementById('shiftAmount');

  // Samples buttons
  document.querySelectorAll('.sample-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      inputA.value = btn.dataset.a;
      inputB.value = btn.dataset.b;
      operation.value = btn.dataset.op;
      runSingle();
    });
  });

  clearBtn.addEventListener('click', () => {
    inputA.value = '';
    inputB.value = '';
    resultBinary.textContent = '--------';
    resultDecimal.textContent = '-';
    resultHex.textContent = '-';
    flagC.textContent = '0';
    flagZ.textContent = '0';
    flagS.textContent = '0';
    flagO.textContent = '0';
    msg.textContent = '';
    renderTrace('00000000','00000000','00000000');
  });

  runBtn.addEventListener('click', runSingle);

  // Validate binary -> returns normalized 8-bit string or null
  function normalizeBin(s, allowEmpty=false) {
    if (typeof s !== 'string') s = String(s);
    s = s.trim();
    if (s === '' && allowEmpty) return null;
    // allow inputs shorter than 8 bits -> left-pad with 0s
    if (!/^[01]*$/.test(s)) return null;
    if (s.length > 8) return null;
    return s.padStart(8,'0');
  }

  // parse 8-bit binary to unsigned int
  function binToUint8(b) { return parseInt(b,2) & 0xFF; }
  // two's complement signed int from 8-bit
  function binToInt8(b) {
    let u = binToUint8(b);
    return u & 0x80 ? u - 256 : u;
  }
  function uint8ToBin(n){ return (n & 0xFF).toString(2).padStart(8,'0'); }
  function uint8ToHex(n){ return '0x' + ((n & 0xFF).toString(16).toUpperCase().padStart(2,'0')); }

  // compute flags for add/sub (signed overflow detection)
  function computeFlagsForAdd(a8, b8, carryIn=0, isSub=false) {
    // a8,b8 are unsigned 0..255
    let result = (a8 + b8 + carryIn) & 0x1FF; // allow 9th carry
    let carry = (result >> 8) & 1;
    let res8 = result & 0xFF;
    let zero = res8 === 0 ? 1 : 0;
    let sign = (res8 >> 7) & 1;
    // overflow: signed overflow occurs when sign of inputs same and sign of result different
    // For subtraction we will compute using A + (~B + 1)
    // Here a8 and b8 are treated as signed
    let aSigned = a8 & 0x80 ? a8 - 256 : a8;
    let bSigned = b8 & 0x80 ? b8 - 256 : b8;
    let resSigned = res8 & 0x80 ? res8 - 256 : res8;
    let overflow = ((aSigned >= 0 && bSigned >= 0 && resSigned < 0) || (aSigned < 0 && bSigned < 0 && resSigned >= 0)) ? 1 : 0;
    return {carry, zero, sign, overflow, res8};
  }

  function runSingle(){
    msg.textContent = '';
    let op = operation.value;
    let aRaw = inputA.value;
    let bRaw = inputB.value;

    // For NOT/SHL/SHR we only need A; B may be ignored
    let a = normalizeBin(aRaw);
    let b = normalizeBin(bRaw, true);

    if (!a) { msg.textContent = 'Operand A must be valid binary (up to 8 bits)'; return; }
    if ((op !== 'NOT' && op !== 'SHL' && op !== 'SHR') && !b) { msg.textContent = 'Operand B must be valid binary (up to 8 bits) for this operation'; return; }

    // operate
    let a8 = binToUint8(a);
    let b8 = b ? binToUint8(b) : 0;
    let res8 = 0, carry=0, zero=0, sign=0, overflow=0;

    if (op === 'ADD') {
      const flags = computeFlagsForAdd(a8, b8, 0, false);
      res8 = flags.res8; carry = flags.carry; zero = flags.zero; sign = flags.sign; overflow = flags.overflow;
    } else if (op === 'SUB') {
      // Subtraction: A - B = A + (~B + 1)
      let bInv = (~b8) & 0xFF;
      const flags = computeFlagsForAdd(a8, bInv, 1, true);
      res8 = flags.res8; carry = flags.carry; zero = flags.zero; sign = flags.sign; overflow = flags.overflow;
      // note: carry flag after two's complement addition often indicates borrow in subtraction; interpretation depends on convention.
    } else if (op === 'AND') {
      res8 = a8 & b8;
      carry = 0; zero = (res8 === 0 ? 1 : 0); sign = (res8 >> 7) & 1; overflow = 0;
    } else if (op === 'OR') {
      res8 = a8 | b8;
      carry = 0; zero = (res8 === 0 ? 1 : 0); sign = (res8 >> 7) & 1; overflow = 0;
    } else if (op === 'XOR') {
      res8 = a8 ^ b8;
      carry = 0; zero = (res8 === 0 ? 1 : 0); sign = (res8 >> 7) & 1; overflow = 0;
    } else if (op === 'NOT') {
      res8 = (~a8) & 0xFF;
      carry = 0; zero = (res8 === 0 ? 1 : 0); sign = (res8 >> 7) & 1; overflow = 0;
    } else if (op === 'SHL') {
      let amt = parseInt(shiftAmount.value) || 1;
      // logical left shift
      let big = (a8 << amt);
      carry = (big >> 8) & 0xFF ? 1 : 0; // if bits fell off to left
      res8 = big & 0xFF;
      zero = (res8===0?1:0); sign=(res8>>7)&1; overflow=0;
    } else if (op === 'SHR') {
      let amt = parseInt(shiftAmount.value) || 1;
      // logical right shift
      let dropped = a8 & ((1<<amt)-1);
      carry = dropped ? 1 : 0;
      res8 = (a8 >>> amt) & 0xFF;
      zero = (res8===0?1:0); sign=(res8>>7)&1; overflow=0;
    } else {
      msg.textContent = 'Unsupported operation';
      return;
    }

    // update UI
    resultBinary.textContent = uint8ToBin(res8);
    resultDecimal.textContent = String((res8 & 0x80) ? (res8 - 256) : res8) + "  (unsigned: " + res8 + ")";
    resultHex.textContent = uint8ToHex(res8);
    flagC.textContent = String(carry);
    flagZ.textContent = String(zero);
    flagS.textContent = String(sign);
    flagO.textContent = String(overflow);

    // animate bit trace
    renderTrace(a, b || '00000000', uint8ToBin(res8));
  }

  // render trace rows for 8 bits with small animation
  function renderTrace(aBin, bBin, rBin) {
    traceEl.innerHTML = ''; // 4 columns: A, B, arrow, Result (but we'll show 8 bits vertically grouped)
    // We'll show rows: bit7..bit0 each as a set
    for (let i=0;i<8;i++){
      let bitIdx = i; // 0..7
      // A bit element
      let aBit = aBin[bitIdx] || '0';
      let bBit = bBin[bitIdx] || '0';
      let rBit = rBin[bitIdx] || '0';

      const row = document.createElement('div');
      row.className = 'bit-row';

      const aBox = document.createElement('div');
      aBox.className = 'bit-box';
      aBox.textContent = aBit;
      // add float animation
      aBox.classList.add('float-bit');

      const bBox = document.createElement('div');
      bBox.className = 'bit-box';
      bBox.textContent = bBit;
      bBox.classList.add('float-bit');

      const arrow = document.createElement('div');
      arrow.className = 'arrow';
      arrow.textContent = '→';

      const rBox = document.createElement('div');
      rBox.className = 'bit-box';
      rBox.textContent = rBit;
      rBox.classList.add('float-bit');

      row.appendChild(aBox);
      row.appendChild(bBox);
      row.appendChild(arrow);
      row.appendChild(rBox);

      traceEl.appendChild(row);

      // tiny stagger for animation
      aBox.style.animationDelay = (i*40)+'ms';
      bBox.style.animationDelay = (i*40+20)+'ms';
      rBox.style.animationDelay = (i*40+80)+'ms';
    }
  }

  // helper conversions used above
  function uint8ToBin(n){ return (n & 0xFF).toString(2).padStart(8,'0'); }
  function uint8ToHex(n){ return '0x' + ((n & 0xFF).toString(16).toUpperCase().padStart(2,'0')); }

  // initial render with defaults
  renderTrace('00000000','00000000','00000000');

  // press Enter to run
  [inputA,inputB].forEach(el => el.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') runSingle();
  }));

  // --- optional: make cursor react to hover on interactive elements ---
  (function setupCursorBehavior(){
    const cursor = document.getElementById('cursor');
    if (!cursor) return;
    document.addEventListener('mousemove', (e)=>{
      cursor.style.left = e.clientX + 'px';
      cursor.style.top = e.clientY + 'px';
    }, {passive:true});

    const interactiveQuery = 'button, .chip, a, input, select, .glow-btn, .chip';
    document.addEventListener('mouseover', (e)=>{
      if (e.target.matches && e.target.matches(interactiveQuery)) {
        cursor.classList.add('cursor-hover');
      }
    });
    document.addEventListener('mouseout', (e)=>{
      if (e.target.matches && e.target.matches(interactiveQuery)) {
        cursor.classList.remove('cursor-hover');
      }
    });
  })();
});
