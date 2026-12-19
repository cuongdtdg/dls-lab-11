typedef unsigned long L;
typedef unsigned char B;
typedef int I;
#define W(x) (*(I*)(x))
#define P(x) (*(L*)(x))
static long call(long n,long a,long b,long c,long d){
register long r10 asm("r10")=d; long v;
asm volatile("syscall":"=a"(v):"a"(n),"D"(a),"S"(b),"d"(c),"r"(r10):"rcx","r11","memory");return v;}
static long clockus(void){long t[2];call(228,1,(long)t,0,0);return t[0]*1000000+t[1]/1000;}
static void delay(long ns){long t[2]={0,ns};call(35,(long)t,0,0,0);}
// x86_64 LDPlayer only. All positions are relative to the ARM64 image.
// Fixed DLS 27.020 data fields, no caller-provided ranges or write operations.
static long fd;
static L base;
static int attach(char **args){
 char path[48]="/proc/",name[48]={0};
 int i=6;
 for(char*p=args[0];*p;p++){
  if(*p<'0'||*p>'9'||i>=15)return 0;
  path[i++]=*p;
 }
 const char*tail="/cmdline";
 for(int n=0;n<9;n++)path[i+n]=tail[n];
 long f=call(2,(long)path,0,0,0);
 if(f<0||call(0,f,(long)name,47,0)<1)return 0;
 call(3,f,0,0,0);
 const char allowed[]="com.firsttouchgames.dls7";
 for(int j=0;j<sizeof(allowed);j++)if(name[j]!=allowed[j])return 0;
 for(char*p=args[1];*p;p++){
  if(*p<'0'||*p>'9'||base>0x7fffffffffffUL/10)return 0;
  base=base*10+*p-'0';
 }
 if(!base || (base&4095))return 0;
 path[i+1]='m';path[i+2]='e';path[i+3]='m';path[i+4]=0;
 fd=call(2,(long)path,0,0,0); // O_RDONLY
 return fd>=0;
}
static int get(int off,void*buf,int len){return call(17,fd,(long)buf,len,base+off)==len;}
static B g[256],a[0x9b8*22],k[800],b[64],s[12],g2[256];
static void cp(B*d,B*x,int n){for(int j=0;j<n;j++)d[j]=x[j];}
#define N (2064+256+22*512+3128+4704+6256+256+22*512)
static B u[N],v[N];
static int snap(B*o){
 if(!get(0xe1b310,g,256)||!get(0xe2cdc8,a,sizeof(a))||!get(0xe499a0,k,800)||!get(0xe717c8,b,64)||!get(0xd53748,s,12)||!get(0xe1b310,g2,256))return -1;
 if(W(g)!=W(g2)||W(g)<0)return 0;
 B*h=o+2064;
 B*ev=o+27672;
 if(!get(0xe71760,ev,104))return -1;
 cp(ev+112,k+16+48,128);cp(ev+240,k+16+32,16);

 cp(h,g+4,8);
 static B path[8+390*40];
 if(!get(0xe17618,path,sizeof(path)))return -1;
 int first=W(path+4);
 if(first<0||first>=390)return 0;
 B*origin=o+21416;
 cp(origin,path,8);
 for(int j=0;j<390;j++){
   B*pt=path+8+40*((j+first)%390);
   cp(origin+16+16*j,pt,12);cp(origin+28+16*j,pt+36,4);
 }
 if(!get(0xe16bdc,h+216,40))return -1; B*cache=h+256+22*512+3128;
 if(!get(0xe1b310+0x30504,cache,8)||!get(0xe4a5c0,cache+8,3128)
    ||!get(0xe1b310+0x2fee8,cache+3136,1564))return -1;
 if(!get(0xe1b310+0x305e8,h+8,16)||!get(0xe1b310+0x2eff8,h+24,72)
   ||!get(0xe49ded,h+96,1)||!get(0xef6434,h+97,1)||!get(0xe49ca0,h+100,4)
   ||!get(0xe16c04,h+104,8)||!get(0xe16ca8,h+112,8)
   ||!get(0xe171b0,h+120,24)||!get(0xe17164,h+144,4)
   ||!get(0xfac3c8,h+256+22*512,3128))return -1;
 for(int side=0;side<2;side++){
   B row[8],ctrl[96],leader[8],*d=h+192+side*12;
   if(!get(0xe1b310+0x2e928+48*side,row,8)||!get(0xe1b310+0xf8+8*side,leader,8))return -1;
   d[0]=167;d[1]=255;d[2]=255;d[3]=0;
   L co=P(row)-base;
   if(co>=0xe499a0&&co+96<=0xe499a0+800&&get(co,ctrl,96)){
     d[3]=!!(ctrl[0x4d]||ctrl[0x45]||ctrl[0x55]||ctrl[0x50]||ctrl[0x48]||ctrl[0x58]);
     for(int j=0;j<22;j++)if(P(ctrl+8)==base+0xe2cdc8+j*0x9b8)d[1]=j;
   }
   for(int j=0;j<22;j++)if(P(leader)==base+0xe2cdc8+j*0x9b8)d[2]=j;
   int off=0xe1b310+0x2c660+side*0x1018;
   if(!get(off+0xa8,h+152+side,1)||!get(off+0xc04,h+156+4*side,4)
    ||!get(off+0xc30,h+164+4*side,4)||!get(off+0xc48,h+172+8*side,8))return -1;
 }
 if(!get(0xe1b310,g2,256)||W(g)!=W(g2))return 0;
 cp(o,g,8);cp(o+8,b+12,44);cp(o+52,k+0x2fc,4);cp(o+56,k+16+56,12);cp(o+68,k+16+108,4);
 o[72]=k[22];o[73]=k[50];o[74]=k[117];o[75]=P(k+8)==base+0xe499b0;
 cp(o+76,s,8);
 int sel=-1,ok=0;
 for(int i=0;i<22;i++){
 L expected=base+0xe2cdc8+i*0x9b8;
 if(P(k+24)==expected)sel=i;
 B*t=a+i*0x9b8,*p=o+128+i*88;
 cp(p,t+12,24);cp(p+24,t+36,12);cp(p+36,t+2,8);cp(p+44,t+0x80a,4);cp(p+48,t+0x878,8);cp(p+56,t+0x924,4);cp(p+60,t+0x59,12);
 p[72]=t[0x890];p[73]=t[0x42];cp(p+74,t+0x810,2);cp(p+76,t+0x870,8);cp(p+84,t+0x44,2);
 B*q=h+256+512*i;
 B*r=ev+256+512*i;
 cp(r,t+0x808,432);cp(r+432,t,12);cp(r+444,t+0x38,16);
 cp(r+460,t+0x90,48);r[508]=t[0x58];r[509]=167;

 cp(q+140,t+0x8b4,4);W(h+188)=(i?W(h+188):0)|((t[0]==1)<<i);cp(q+504,t+0x948,8);cp(q,t+0x354,2);cp(q+2,t+0x808,2);cp(q+4,t+0x880,16);
 cp(q+20,t+0x908,28);cp(q+48,t+0x8a8,8);cp(q+56,t+0x934,16);
 cp(q+72,t+0x950,4);cp(q+76,t+0x95c,8);cp(q+84,t+0x988,12);
 cp(q+96,t+0x48,16);cp(q+112,t+0x814,8);cp(q+120,t+0x92c,2);
 cp(q+122,t+0x824,2);cp(q+124,t+0x834,8);cp(q+132,t+0x30,8);
 for(int j=0;j<18;j++)cp(q+144+20*j,t+0x358+20*((W(g)%60+60-j)%60),20);
 if(P(g+72+8*i)==expected && P(g2+72+8*i)==expected && p[44]*11+p[45]==i && p[45]<11)ok++;
 }
 W(o+84)=sel;W(o+88)=ok;if(!get(0xe4a2f0,o+92,8))return -1;
 return 1;
}
static int run(){
 // Compare the selected fields across two independently bracketed reads.
 
 long start=clockus(),last=0;
 int tick=-1,attempt=0,fail=0,changes=0;
 while(clockus()-start<300000000L){
 long t=clockus();int r=snap(u);attempt++;
 if(r<0)return 2;
 if(!r){fail++;continue;}
 if(W(u)==tick && t-last<100000){delay(1400000);continue;}
 delay(480000);
 int z=snap(v);if(z<0)return 3;
 int eq=z;
 for(int i=0;i<N && eq;i++)if((i<100||i>=128) && u[i]!=v[i])eq=0;
 if(!eq){changes++;delay(450000);continue;}
 tick=W(u);last=clockus();W(u+104)=attempt;W(u+108)=fail;W(u+112)=changes;W(u+116)=0x3270ab15;P(u+120)=last;W(u+100)=last-t;
 long n=0;while(n<N){long w=call(1,1,(long)u+n,N-n,0);if(w<1)return 4;n+=w;}
 delay(1250000);
 }
 return 0;
}

__attribute__((used)) void entry(L*stack){
 int result=1;
 if(stack[0]==3 && attach((char**)&stack[2]))result=run();
 call(60,result,0,0,0);
 __builtin_unreachable();
}
__asm__(".global _start\n_start:\n mov %rsp,%rdi\n and $-16,%rsp\n call entry\n");
