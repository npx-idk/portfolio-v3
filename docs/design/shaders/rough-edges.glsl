precision mediump float;
/** @resolution */
uniform vec2 u_resolution;
/** @label Content */
uniform sampler2D u_content;
/**
 * @label Roughness (px)
 * @default 3
 * @range 0, 12
 */
uniform float u_scale;
/**
 * @label Frequency
 * @default 0.08
 * @range 0.01, 0.4
 */
uniform float u_freq;
/**
 * @label Seed
 * @default 3
 * @range 0, 100
 */
uniform float u_seed;
float hash(vec2 p){return fract(sin(dot(p+u_seed,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);}
float fbm(vec2 p){float v=0.0,a=0.5;for(int k=0;k<4;k++){v+=a*noise(p);p*=2.0;a*=0.5;}return v;}
void main(){
 vec2 p=gl_FragCoord.xy*u_freq;
 vec2 d=vec2(fbm(p),fbm(p+vec2(17.3,9.1)))-0.5;
 vec2 uv=(gl_FragCoord.xy+d*2.0*u_scale)/u_resolution;
 gl_FragColor=texture2D(u_content,uv);
}