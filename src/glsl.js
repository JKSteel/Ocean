// Shared GLSL chunks, prepended to the shaders that need them.

export const NOISE_GLSL = /* glsl */`
  float hash21(vec2 p){
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++){
      v += a * vnoise(p);
      p = p * 2.02 + 17.3;
      a *= 0.5;
    }
    return v;
  }
`;

export const SKY_GLSL = /* glsl */`
  uniform vec3 uZenith, uHorizon, uHorizonLow, uSunColor, uSunDir;

  vec3 skyColor(vec3 dir){
    float h = dir.y;
    float t = pow(clamp(h, 0.0, 1.0), 0.52);
    vec3 col = mix(uHorizon, uZenith, t);
    col = mix(uHorizonLow, col, smoothstep(-0.22, 0.06, h));

    float sd = max(dot(dir, uSunDir), 0.0);
    // wide atmospheric bloom around the sun, then the disc itself
    col += uSunColor * pow(sd, 4.0)  * 0.20;
    col += uSunColor * pow(sd, 42.0) * 0.42;
    col += uSunColor * pow(sd, 1600.0) * 6.0;
    return col;
  }
`;
