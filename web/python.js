/* A deliberately small Python interpreter for integer console exercises.
   No JS eval, Python runtime, dynamic imports or generated functions. */
const consolePython = (()=>{
  "use strict";
  const reject=message=>{throw new Error(message);};
  const ident=/^[A-Za-z_][A-Za-z0-9_]*$/;
  const forbidden=new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
  const isName=s=>typeof s==="string"&&ident.test(s)&&!forbidden.has(s);
  const clean=v=>String(v).trim().replace(/\s+/g," ").toLowerCase();
  const int=n=>{if(!Number.isSafeInteger(n))reject("Expected a small, whole number.");return n;};
  function tokenize(src) {
    if(typeof src!=="string"||!src.trim()||src.length>1024||/[^\x20-\x7e\n]/.test(src))reject("Use 1–1,024 ASCII characters and spaces for indents.");
    const ls=src.split("\n"),tokens=[],rows=[],depth=[0];
    const count=ls.length-Number(src.endsWith("\n"));
    const push=(s,kind,line,col)=>{const t={s,kind,line,col,i:tokens.length};tokens.push(t);return t;};
    for(let j=0;j<count;j++) {
      const raw=ls[j],indent=raw.length-raw.trimStart().length,line=j+1;
      if(!raw.trim()||raw.trimStart().startsWith("#"))continue;
      while(indent<depth[depth.length-1]) {depth.pop();push("","structure",line,indent);}
      if(indent>depth[depth.length-1]) {
        push(raw.slice(0,indent),"structure",line,0);depth.push(indent);
      }
      const parts=[];
      let c=indent;
      while(c<raw.length) {
        if(raw[c]===" "){c++;continue;}
        if(raw[c]==="#")break;
        const m=/^(?:([A-Za-z_][A-Za-z_\d]*)|(\d+)|('[^'\\]*'|"[^"\\]*")|(\/\/=|\*\*=|==|!=|<=|>=|\+=|-=|\*=|%=|&=|\|=|\^=|\/\/|\*\*|<<|>>|\[|\]|[-:,()=<>+*.%&|^~]))/.exec(raw.slice(c));
        if(!m){
          const hint=raw[c]==="/"?"Use // for floor division. This interpreter has no fractions.":
            raw[c]==="'"||raw[c]==='"'?"Check the closing quote. String escapes are unsupported.":
            "Use integer arithmetic such as +, -, *, // or %.";
          const error=new Error("Unsupported “"+raw[c]+"” on line "+line+". "+hint);
          error.line=line;error.column=c+1;
          throw error;
        }
        const s=m[0],kind=m[1]?"name":m[2]?"number":m[3]?"string":"op";
        if(kind==="number"&&/[a-zA-Z_]/.test(raw[c+s.length]||""))reject("Separate numbers from words on line "+line+".");
        if(kind==="number"&&(s.length>12||/^0\d/.test(s)))reject("Use decimal integers up to 12 digits, with no leading zeros.");
        if(kind==="string"&&s.length>66)reject("Keep quoted strings under 65 characters.");
        parts.push(push(s,kind,line,c));c+=s.length;
      }
      push(j<ls.length-1?"\n":"","structure",line,raw.length);
      rows.push({indent,line,parts});
    }
    while(depth.length>1){depth.pop();push("","structure",count+1,0);}
    if(!rows.length||tokens.length>256)reject("Use 1 to 256 Python tokens.");
    return {rows,tokens};
  }
  function tick(e,n=1){
    e.left-=n;if(e.left<0)reject("Script takes too many steps. Use smaller inputs and shorter loops.");
  }
  function short(n){if(n>512)reject("Sequences can contain up to 512 items.");return n;}
  const atomic=x=>{
    if(!["number","string","boolean"].includes(typeof x))reject("Use a flat list of small integers or strings.");
    return x;
  };
  const builtins=new Set("min max sum len int abs map print input bool str list range sorted all any".split(" "));
  function target(s){
    if(s==="import"||s==="from")reject("Imports are unavailable. Use built-in functions such as int, abs or sum.");
    if(!isName(s)||builtins.has(s))reject("Choose a variable name that is not a keyword or built-in function.");
    return s;
  }
  const index=(a,i)=>{
    if(typeof a!=="string"&&!Array.isArray(a))reject("Only list and string indexing is supported.");
    i=int(i);if(i<0)i+=a.length;
    if(i>=a.length||i<0)reject("Index out of range.");
    return i;
  };
  class Span {
    constructor(args){
      if(!args.length||args.length>3)reject("Use one to three integers in range.");
      const values=args.map(int);
      this.lo=values.length>1?values[0]:0;
      this.step=values[2]??1;
      if(!this.step)reject("Use a non-zero step for range.");
      const stop=values.length>1?values[1]:values[0];
      this.length=short(Math.max(0,Math.ceil(int(stop-this.lo)/this.step)));
    }
    values(){return Array.from({length:this.length},(_,i)=>int(this.lo+i*this.step));}
  }
  function sequenceOf(x,e) {
    const v=x instanceof Span?x.values():consume(x);
    if(!Array.isArray(v)&&typeof v!=="string")reject("Expected a list or string.");
    tick(e,short(v.length));
    return typeof v==="string"?Array.from(v):v;
  }
  function sortValues(x,e){
    const a=sequenceOf(x,e).slice();
    if(a.some(v=>typeof v!==typeof a[0]))reject("Sort values of a single type.");
    return a.sort((a,b)=>a===b?0:a<b?-1:1);
  }
  function member(x,name,args,e){
    if(typeof x==="string"){
      tick(e,x.length);
      if(args.length===0){
        if(name==="split")return x.trim()?x.trim().split(/\s+/):[];
        if(name==="lower")return x.toLowerCase();
        if(name==="upper")return x.toUpperCase();
        if(name==="strip")return x.trim();
        if(name==="rstrip")return x.trimEnd();
        if(name==="lstrip")return x.trimStart();
        if(name==="capitalize")return x.slice(0,1).toUpperCase()+x.slice(1).toLowerCase();
      }
      if(args.length===1&&typeof args[0]==="string"){
        const y=args[0];
        if(name==="split"&&y)return x.split(y);
        if(name==="find")return x.indexOf(y);
        if(name==="index"&&x.includes(y))return x.indexOf(y);
        if(name==="count")return y?x.split(y).length-1:x.length+1;
      }
    }else if(Array.isArray(x)&&args.length===1){
      tick(e,x.length);
      if(name==="count")return x.filter(v=>relation("==",v,atomic(args[0]))).length;
      if(name==="index"){
        const i=x.findIndex(v=>relation("==",v,atomic(args[0])));if(i>=0)return i;
      }
    }
    reject("Unsupported method or argument.");
  }
  function arithmetic(op,a,b) {
    if(op==="+"&&Array.isArray(a)&&Array.isArray(b)){short(a.length+b.length);return a.concat(b);}
    if(op==="*"&&(typeof a==="string"||Array.isArray(a)||typeof b==="string"||Array.isArray(b))){
      const [x,m]=typeof a==="string"||Array.isArray(a)?[a,b]:[b,a];
      const n=x.length?Math.max(0,int(m)):0;
      short(x.length*n);
      return typeof x==="string"?x.repeat(n):Array.from({length:n*x.length},(_,i)=>x[i%x.length]);
    }
    if(op==="+"&&typeof a==="string"&&typeof b==="string") {
      if(a.length+b.length>512) reject("String too long.");
      return a+b;
    }
    a=int(typeof a==="boolean"?Number(a):a);b=int(typeof b==="boolean"?Number(b):b);
    if(op==="+")return int(a+b);
    if(op==="-")return int(a-b);
    if(op==="*")return int(a*b);
    if(op==="**"){
      if(b<0||b>53)reject("Use exponents between 0 and 53.");
      return int(Number(BigInt(a)**BigInt(b)));
    }
    if(["&","^","|","<<",">>"].includes(op)){
      if((op==="<<"||op===">>")&&(b<0||b>53))reject("Use a small shift count.");
      const u=BigInt(a),v=BigInt(b);
      return int(Number(op==="&"?u&v:op==="^"?u^v:op==="|"?u|v:op==="<<"?u<<v:u>>v));
    }
    if(!b)reject("Division by zero.");
    if(op==="//")return int(Math.floor(a/b));
    if(op==="%") {const r=a%b;return r&&(r<0)!==(b<0)?r+b:r;}
    reject("Unsupported arithmetic.");
  }
  class Mapping {
    constructor(words){this.words=words;}
    values(){const words=this.words;this.words=[];return words.map(cast);}
  }
  const consume=x=>x instanceof Mapping?x.values():x;
  function relation(op,a,b) {
    if(a instanceof Span||b instanceof Span)reject("Use range only in loops or sequence operations.");
    if(a instanceof Mapping||b instanceof Mapping)reject("Unpack map first.");
    if(Array.isArray(a)||Array.isArray(b)){
      if(!["==","!="].includes(op))reject("Compare individual values.");
      const same=Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>relation("==",x,b[i]));
      return op==="=="?same:!same;
    }
    if(typeof a==="boolean")a=Number(a);
    if(typeof b==="boolean")b=Number(b);
    if(op==="==")return a===b;
    if(op==="!=")return a!==b;
    if(typeof a!==typeof b||!["string","number"].includes(typeof a))reject("Incompatible comparison.");
    if(op==="<")return a<b;
    if(op===">")return a>b;
    if(op==="<=")return a<=b;
    if(op===">=")return a>=b;
    reject("Unsupported relation.");
  }
  function cast(v) {
    if(typeof v==="boolean")return Number(v);
    if(typeof v==="number")return int(v);
    if(typeof v!=="string"||!/^[-+]?[0-9]{1,12}$/.test(v.trim()))reject("Enter whole numbers separated by spaces.");
    return int(Number(v));
  }
  const truth=x=>Array.isArray(x)||x instanceof Span?x.length>0:!!x;
  function display(v) {
    if(v instanceof Mapping||v instanceof Span)reject("Unpack map or range before printing.");
    if(Array.isArray(v)){
      if(v.reduce((n,t)=>n+String(t).length+2,0)>1200)reject("Output too long.");
      return "["+v.map(x=>{
      if(typeof x!=="string")return display(x);
      const q=x.includes("'")&&!x.includes('"')?'"':"'";
      return q+x.replaceAll("\\","\\\\").replaceAll(q,"\\"+q)+q;
    }).join(", ")+"]";
    }
    return v===true?"True":v===false?"False":String(v);
  }
  function expressions(items,line) {
    let j=0;
    const next=()=>items[j]?.s;
    function eat(w){if(next()!==w)return false;j++;return true;}
    function must(w){if(!eat(w))reject("Expected "+w+" on line "+line+".");}
    function readArgs() {
      const args=[];
      if(!eat(")")){do{args.push(conditional());}while(eat(","));must(")");}
      return args;
    }
    function primary() {
      const t=items[j++];if(!t)reject("Missing value on line "+line+".");
      const s=t.s;
      let fn;
      if(t.kind==="number")fn=()=>Number(s);
      else if(t.kind==="string")fn=()=>s.slice(1,-1);
      else if(s==="True"||s==="False")fn=()=>s==="True";
      else if(s==="("){fn=conditional();must(")");}
      else if(s==="["){
        if(eat("]"))fn=()=>[];
        else{
          const first=conditional();
          if(eat("for")){
            const variable=target(items[j++]?.s);
            must("in");const from=either(),test=eat("if")?either():null;must("]");
            fn=e=>{
              const xs=sequenceOf(from(e),e),out=[],outer=e.env;
              e.env=new Map(outer);
              for(const x of xs){
                e.env.set(variable,x);
                if(!test||truth(test(e)))out.push(atomic(first(e)));
                tick(e);
              }
              e.env=outer;return out;
            };
          }else{
            const entries=[first];
            while(eat(",")&&next()!=="]")entries.push(conditional());
            must("]");fn=e=>entries.map(f=>atomic(f(e)));
          }
        }
      }
      else if(isName(s)&&eat("(")) {
        if(s==="map"){
          must("int");must(",");
          const inner=conditional();must(")");
          fn=e=>{const a=inner(e);if(!Array.isArray(a))reject("Use map(int, input().split()).");return new Mapping(a);};
        }else {
          const args=readArgs();
          if(!builtins.has(s)||s==="print")reject("Unsupported function on line "+line+".");
          fn=e=>{
            const q=args.map(f=>f(e)),v=q[0];
            tick(e);
            if(s==="range")return new Span(q);
            if(s==="list"&&!q.length)return [];
            if(s==="input"&&!q.length){
              if(!e.read.length)reject("More input lines needed.");
              return e.read.shift();
            }
            if(q.length===1) {
              if(s==="int")return cast(v);
              if(s==="abs")return Math.abs(int(v));
              if(s==="bool")return truth(v);
              if(s==="str"){const text=display(v);short(text.length);return text;}
              if(s==="len"&&(typeof v==="string"||Array.isArray(v)))return v.length;
              if(s==="len"&&v instanceof Span)return v.length;
              if(s==="sum")return sequenceOf(v,e).reduce((a,b)=>arithmetic("+",a,b),0);
              if(s==="sorted")return sortValues(v,e);
              if(s==="list")return sequenceOf(v,e).slice();
              if(s==="any")return sequenceOf(v,e).some(truth);
              if(s==="all")return sequenceOf(v,e).every(truth);
            }
            if(s==="min"||s==="max"){
              const z=q.length===1?sequenceOf(v,e):q;
              if(z.length)return (s==="min"?Math.min:Math.max)(...z.map(int));
            }
            reject("Check the arguments on line "+line+".");
          };
        }
      } else if(isName(s)){
        fn=e=>{if(!e.env.has(s))reject("Unknown variable "+s+" on line "+line+".");return e.env.get(s);};
      } else reject("Unsupported expression on line "+line+".");
      while(next()==="."||next()==="["){
        const original=fn;
        if(eat(".")){
          const method=items[j++]?.s;
          if(/^\d+$/.test(method))reject("Use integers instead of decimal fractions on line "+line+".");
          if(!["count","index","find","split","lower","upper","capitalize","strip","lstrip","rstrip"].includes(method))reject("Unsupported method on line "+line+".");
          must("(");const args=readArgs();
          fn=e=>member(original(e),method,args.map(f=>f(e)),e);
        }else{
          must("[");const a=next()!==":"?conditional():null;
          if(eat(":")){
            const b=next()!=="]"?conditional():null;must("]");
            fn=e=>{
              const xs=original(e);
              if(!Array.isArray(xs)&&typeof xs!=="string")reject("Slice a list or string.");
              tick(e,xs.length);return xs.slice(a?int(a(e)):0,b?int(b(e)):xs.length);
            };
          }else{
            must("]");
            fn=e=>{const v=original(e);return v[index(v,a(e))];};
          }
        }
      }
      return fn;
    }
    function unary(){
      if(eat("-")){const f=unary();return e=>-int(f(e));}
      if(eat("+")){const f=unary();return e=>int(f(e));}
      if(eat("~")){const f=unary();return e=>int(-1-int(f(e)));}
      const a=primary();
      if(eat("**")){const b=unary();return e=>arithmetic("**",a(e),b(e));}
      return a;
    }
    function pairs(child,ops){
      let a=child();
      while(ops.includes(next())){
        const op=items[j++].s,b=child(),first=a;
        a=e=>arithmetic(op,first(e),b(e));
      }
      return a;
    }
    const multiply=()=>pairs(unary,["*","//","%"]);
    const add=()=>pairs(multiply,["+","-"]);
    const shift=()=>pairs(add,["<<",">>"]);
    const mask=()=>pairs(shift,["&"]);
    const exclusive=()=>pairs(mask,["^"]);
    const merge=()=>pairs(exclusive,["|"]);
    function comparison(){
      const a=merge(),chain=[];
      while(["<","<=",">",">=","==","!=","in","not"].includes(next())){
        let token=items[j++];
        if(token.s==="not"){must("in");token={...token,s:"not in"};}
        chain.push([token,merge()]);
      }
      if(!chain.length)return a;
      return e=>{
        let x=a(e);
        for(const [t,g] of chain) {
          const y=g(e);
          if(chain.length===1&&typeof x==="number"&&typeof y==="number")e.operands.set(t.i,[x,y]);
          if(t.s==="in"||t.s==="not in"){
            if(typeof y==="string"&&typeof x!=="string")reject("Search text with text.");
            const match=typeof y==="string"?y.includes(x):sequenceOf(y,e).some(v=>relation("==",x,v));
            if(match!==(t.s==="in"))return false;
          }else if(!relation(t.s,x,y))return false;
          x=y;
        }
        return true;
      };
    }
    function invert(){if(eat("not")){const a=invert();return e=>!truth(a(e));}return comparison();}
    function both(){let a=invert();while(eat("and")){const f=a,b=invert();a=e=>{const v=f(e);return truth(v)?b(e):v;};}return a;}
    function either(){let a=both();while(eat("or")){const f=a,b=both();a=e=>{const v=f(e);return truth(v)?v:b(e);};}return a;}
    function conditional(){
      const a=either();if(!eat("if"))return a;
      const c=either();must("else");const b=conditional();
      return e=>truth(c(e))?a(e):b(e);
    }
    return {read:conditional,readArgs,must,eat,peek:next,finish:()=>{if(j!==items.length)reject("Unsupported syntax on line "+line+".");}};
  }
  function statement(row) {
    const {parts,line}=row;
    if(parts[0].s==="print") {
      const p=expressions(parts.slice(1),line);p.must("(");
      const args=[];
      if(!p.eat(")")){
        do{const spread=p.eat("*");args.push([spread,p.read()]);}while(p.eat(",")&&p.peek()!==")");
        p.must(")");
      }
      p.finish();
      return e=>{
        const values=[];
        for(const [spread,f] of args){
          const v=f(e);
          if(spread)values.push(...sequenceOf(v,e));else values.push(v);
        }
        const msg=values.map(display).join(" ");
        e.printed+=msg.length+1;
        if(e.printed>1800)reject("Output too long.");
        e.lines.push(msg);
      };
    }
    if(parts[1]?.s==="."){
      const name=target(parts[0].s),method=parts[2]?.s,p=expressions(parts.slice(3),line);
      if(!["sort","append","reverse"].includes(method))reject("Unsupported list operation.");
      p.must("(");const args=p.readArgs();p.finish();
      if(args.length!==Number(method==="append"))reject("Check the list method on line "+line+".");
      return e=>{
        const a=e.env.get(name);
        if(!Array.isArray(a))reject("Expected a list on line "+line+".");
        if(method==="append"){short(a.length+1);a.push(atomic(args[0](e)));}
        if(method==="sort")a.splice(0,a.length,...sortValues(a,e));
        if(method==="reverse"){tick(e,a.length);a.reverse();}
      };
    }
    const p=expressions(parts,line);
    let i=0;
    const names=[];
    do{const name=target(parts[i++]?.s);names.push(name);p.must(name);i++;}while(p.eat(","));
    let sub;
    if(p.eat("[")){
      if(names.length!==1)reject("Update one list at a time.");
      sub=p.read();p.must("]");
    }
    const op=p.peek();
    if(!["=","+=","-=","*=","//=","%=","**=","&=","|=","^="].includes(op)||(names.length>1&&op!=="="))reject("Expected assignment on line "+line+".");
    p.must(op);
    const all=[];
    do{all.push(p.read());}while(p.eat(","));
    p.finish();
    return e=>{
      let vals=all.map(fn=>fn(e));
      if(names.length>1&&vals.length===1)vals=sequenceOf(vals[0],e).slice();
      if(vals.length!==names.length)reject("Wrong number of fields on line "+line+".");
      if(sub){
        const a=e.env.get(names[0]);
        if(!Array.isArray(a))reject("Assign into a list.");
        const j=index(a,sub(e));
        a[j]=atomic(op==="="?vals[0]:arithmetic(op.slice(0,-1),a[j],vals[0]));
      }else{
        names.forEach((k,i)=>{
          const old=e.env.get(k),v=op==="="?vals[i]:arithmetic(op.slice(0,-1),old,vals[i]);
          if(op!=="="&&Array.isArray(old))old.splice(0,old.length,...v);
          else e.env.set(k,v);
        });
      }
    };
  }
  function compile(src) {
    const {tokens,rows}=tokenize(src);
    let pos=0;
    function sequence(indent,inLoop=false){
      const statements=[];
      const suite=(line,loop)=>{
        if(!rows[pos]||rows[pos].indent<=indent)reject("Indent the body after line "+line+".");
        return sequence(rows[pos].indent,loop);
      };
      while(pos<rows.length&&rows[pos].indent>=indent){
        const row=rows[pos],head=row.parts[0].s;
        if(row.indent!==indent)reject("Misaligned indentation on line "+row.line+".");
        if(head==="if"){
          const branches=[];
          do {
            const {parts,line}=rows[pos++],type=parts[0].s;
            const read=expressions(parts.slice(1),line);
            const test=type==="else"?null:read.read();read.must(":");read.finish();
            branches.push({test,line,body:suite(line,inLoop)});
            if(type==="else")break;
          }while(pos<rows.length&&rows[pos].indent===indent&&["elif","else"].includes(rows[pos].parts[0].s));
          statements.push(e=>{
            for(const r of branches){
              tick(e);e.seen.add(r.line);
              if(!r.test||truth(r.test(e)))return r.body(e);
            }
          });
          continue;
        }
        pos++;
        const {parts,line}=row;
        if(head==="for"||head==="while"){
          const key=head==="for"?target(parts[1]?.s):null;
          const read=expressions(parts.slice(key?2:1),line);
          if(key)read.must("in");
          const f=read.read();read.must(":");read.finish();
          const group=suite(line,true);
          statements.push(e=>{
            e.seen.add(line);tick(e);
            if(key){
              for(const v of sequenceOf(f(e),e)){
                tick(e);e.env.set(key,v);
                if(group(e)==="break")break;
              }
            }else{
              while(truth(f(e))){
                tick(e);
                if(group(e)==="break")break;
              }
            }
          });
        }else if(parts.length===1&&(head==="continue"||head==="break"||head==="pass")){
          if(head!=="pass"&&!inLoop)reject("Use break or continue inside a loop.");
          statements.push(e=>{tick(e);e.seen.add(line);return head==="pass"?undefined:head;});
        }else{
          const step=statement(row);
          statements.push(e=>{tick(e);e.seen.add(row.line);step(e);});
        }
      }
      return e=>{for(const step of statements){const jump=step(e);if(jump)return jump;}};
    }
    const body=sequence(0);
    function run(input){
      if(!input.trim()||input.length>360||/[^\n\x20-\x7e]/.test(input))reject("Enter short ASCII input.");
      const state={left:4096,printed:0,read:input.replace(/\n$/,"").split("\n"),env:new Map(),seen:new Set(),operands:new Map(),lines:[]};
      body(state);
      const raw=state.lines.join("\n"),out=clean(raw);
      if(!out||out.length>512)reject("Print a short, nonempty answer for each example.");
      return {out,raw,seen:state.seen,operands:state.operands};
    }
    return {run,tokens};
  }
  return {compile,tokenize,relation,clean};
})();
if(typeof module!=="undefined"&&module.exports)module.exports={consolePython};
