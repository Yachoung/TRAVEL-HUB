#include <math.h>
#include <stdlib.h>
#include <string.h>
#define CL(v,a,b) ((v)<(a)?(a):(v)>(b)?(b):(v))
/* anisotropic Kuwahara. img HxWx3 float, tx,ty tangent, A anisotropy 0..1 */
void kuwa(const float*im,const float*tx,const float*ty,const float*A,float*out,int W,int H,int R,float q){
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
  int i=y*W+x;float an=A[i],a=R*(1+an),b=R/(1+an),c=tx[i],s=ty[i];
  float m[8][3]={{0}},v[8][3]={{0}},w[8]={0};int M=(int)ceilf(a);
  for(int dy=-M;dy<=M;dy++)for(int dx=-M;dx<=M;dx++){
   float u=(c*dx+s*dy)/a,t=(-s*dx+c*dy)/b,d=u*u+t*t;if(d>1)continue;
   int xx=CL(x+dx,0,W-1),yy=CL(y+dy,0,H-1);const float*p=im+3*(yy*W+xx);float g=expf(-3*d);
   float an2=atan2f(t,u)*1.2732395f;if(an2<0)an2+=8;int k0=(int)an2;float f=an2-k0;k0&=7;int k1=(k0+1)&7;
   for(int z=0;z<2;z++){int k=z?k1:k0;float ww=g*(z?f:1-f);if(d==0){ww=g/8;}
     w[k]+=ww;for(int j=0;j<3;j++){m[k][j]+=ww*p[j];v[k][j]+=ww*p[j]*p[j];}}
   if(d==0)for(int k=0;k<8;k++){w[k]+=g/8;for(int j=0;j<3;j++){m[k][j]+=g/8*p[j];v[k][j]+=g/8*p[j]*p[j];}}
  }
  float S=0,o[3]={0};
  for(int k=0;k<8;k++){if(w[k]<=0)continue;float sg=0;for(int j=0;j<3;j++){m[k][j]/=w[k];float vv=v[k][j]/w[k]-m[k][j]*m[k][j];sg+=vv>0?vv:0;}
   float al=1/(1+powf(sqrtf(sg)*40,q));S+=al;for(int j=0;j<3;j++)o[j]+=al*m[k][j];}
  for(int j=0;j<3;j++)out[3*i+j]=o[j]/S;
 }}
/* flow based DoG lines on L (0..1) */
static float samp(const float*L,int W,int H,float x,float y){x=CL(x,0,W-1.001f);y=CL(y,0,H-1.001f);int a=x,b=y;float f=x-a,g=y-b;const float*p=L+b*W+a;return (p[0]*(1-f)+p[1]*f)*(1-g)+(p[W]*(1-f)+p[W+1]*f)*g;}
void fdog(const float*L,const float*tx,const float*ty,float*out,int W,int H,float se,float sm,float tau){
 float*d=malloc(sizeof(float)*W*H);float sr=se*1.6f;int R=ceilf(sr*2.5f);
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){int i=y*W+x;float nx=-ty[i],ny=tx[i],a=0,b=0,wa=0,wb=0;
  for(int k=-R;k<=R;k++){float v=samp(L,W,H,x+nx*k,y+ny*k),g1=expf(-k*k/(2*se*se)),g2=expf(-k*k/(2*sr*sr));a+=v*g1;wa+=g1;b+=v*g2;wb+=g2;}
  d[i]=a/wa-tau*b/wb;}
 int S=ceilf(sm*2);
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){int i=y*W+x;float s=d[i],w=1;
  for(int dir=-1;dir<=1;dir+=2){float px=x,py=y,ox=tx[i]*dir,oy=ty[i]*dir;
   for(int k=1;k<=S;k++){px+=ox;py+=oy;int a=(int)(px+.5f),b=(int)(py+.5f);if(a<0||b<0||a>=W||b>=H)break;int j=b*W+a;float g=expf(-k*k/(2*sm*sm));s+=g*d[j];w+=g;
    float cx=tx[j],cy=ty[j];if(cx*ox+cy*oy<0){cx=-cx;cy=-cy;}ox=cx;oy=cy;}}
  out[i]=s/w;}
 free(d);}
