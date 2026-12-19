// LDPlayer x86_64. The only output is a touchscreen report for slots 0..3.
// Eight-byte records as lowercase hex. Windows stdin can truncate binary 0x1a.
typedef unsigned short U;
typedef struct { long time[2]; U type,code; int value; } Event;
typedef struct { unsigned char slot,kind; U x,y,id; } Message;
static long sys(long nr,long a,long b,long c) {
 long ret;
 asm volatile("syscall":"=a"(ret):"a"(nr),"D"(a),"S"(b),"d"(c):"rcx","r11","memory");
 return ret;
}
static int fd,held;
static Event events[8];
static int count;
static void emit(U t,U c,int v){Event *e=&events[count++];e->type=t;e->code=c;e->value=v;}
static int report(Message m){
 if(m.slot>3||m.kind<1||m.kind>3||m.x>=1280||m.y>=720)return 0;
 int bit=1<<m.slot, down=m.kind==1, up=m.kind==3;
 if(down==!!(held&bit))return 0;
 count=0;
 emit(3,47,m.slot);
 if(down){emit(3,57,m.id);emit(3,58,1);}
 if(!up){emit(3,53,m.x);emit(3,54,m.y);}
 else {emit(3,58,0);emit(3,57,-1);}
 if(!held||(up&&held==bit)){emit(1,330,down);emit(1,325,down);}
 emit(0,0,0);
 if(down)held|=bit;
 long bytes=count*sizeof(Event);
 if(sys(1,fd,(long)events,bytes)!=bytes)return 0;
 if(up)held&=~bit;
 return 1;
}
static void run(void){
 fd=sys(2,(long)"/dev/input/event2",1,0);
 if(fd<0)return;
 Message m; unsigned char line[16];
 int pos=0;
 for(;;){
   struct {int fd; U events,revents;} pipe={0,1,0};
   if(sys(7,(long)&pipe,1,220)<=0)break;
   long n=sys(0,0,(long)line+pos,sizeof line-pos);
   if(n<=0)break;
   pos+=n;
   if(pos==sizeof line){
     pos=0;
     for(int j=0;j<16;j++){
       int c=line[j],v=c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:-1;
       if(v<0)goto done;
       if(j%2)((unsigned char*)&m)[j/2]|=v;
       else ((unsigned char*)&m)[j/2]=v<<4;
     }
     if(m.kind&&!report(m))break;
   }
 }
 done: for(int i=3;i>=0;i--)if(held&(1<<i))report((Message){i,3,0,0,0});
}
__attribute__((used)) void main_loop(void){run();sys(60,0,0,0);}
asm(".global _start\n_start:\n andq $-16,%rsp\n call main_loop\n");
