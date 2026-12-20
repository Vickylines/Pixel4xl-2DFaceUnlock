package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.clamp;
import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.blend;
import static com.yusd.pixel2dface.FocusRibbon.mix;
import static com.yusd.pixel2dface.IslandMotion.sample;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;

/**
 * Two rotating meridians, each formed by opposite corners of the waiting face.
 * The minor axis is signed so a plane can turn edge-on without reversing its motion.
 * Each exposure is evaluated from the same clock, including when a display skips a frame.
 */
final class IslandOrbit {
    // Optical poses in design time, starting at 67. Angle in degrees, signed
    // cos(inclination), projected radius, horizontal and vertical displacement.
    private static final float[] PITCH_A = {
        57,66,73,84,96,111,129,133,119,110,97,115,124,110,106,97
    };
    private static final float[] FLAT_A = {
        .76f,.634f,.50f,.33f,.145f,-.044f,-.245f,-.436f,-.65f,-.88f,-.98f,-.97f,-.716f,-.233f,-.198f,.116f
    };
    private static final float[] R_A = {85,84,83,82,81,81,83,84,85,85,85,85,86,87,87,86};
    private static final float[] X_A = {-9,-10,-9,-7,-4,0,4,6,4,2,1,0,-1,0,4,4};
    private static final float[] Y_A = {7,6,5,4,2,0,1,4,3,1,0,-1,-3,-3,-1,0};
    private static final float[] PITCH_B = {
        -22,-13,-7,-7,-10,-20,-35,-43,-33,-7,-7,-21,-35,-52,-68,-79,-86,-90
    };
    private static final float[] FLAT_B = {
        .66f,.50f,.286f,.06f,-.16f,-.35f,-.5f,-.604f,-.57f,-.28f,.232f,.425f,.52f,
        .565f,.644f,.754f,.91f,.947f,.978f,.992f,.998f,1
    };
    private static final float[] R_B = {85,85,84,83,82,83,84,84,85,85,85,85,86,86,86,86};
    private static final float[] X_B = {-1,0,0,1,2,4,6,7,5,2,1,2,6,9,10,11,8,5,3,2,1,0};
    private static final float[] Y_B = {-8,-8,-6,-2,1,6,7,5,0,-1,0,3,6,4,2,1,0};
    private static final float[] LUMA = {1,1,1,.94f,.90f,.94f,.90f,.76f,.68f,.7f,.76f,.80f,
            .79f,.92f,.94f,.715f,.68f,.73f,.84f,.97f,1};
    // At this instant both halves share a centreline and the open tips are dark.
    private static final float SEALED = 67.45f;
    // A resting corner is shorter than half a meridian. The last
    // endpoint and rounded cap are sampled explicitly at either density.
    private static final int N = 40, ARC = N / 2;
    // In design coordinates this is less than 0.003 px² at 560 dpi.
    private static final float MIN_TWICE_AREA = .01f;
    private static final int ROWS = 4;
    private static final int CAP = 6;
    private static final int SEGMENT = (ROWS-1)*6;
    private static final int SECTIONS = N+1+2*CAP;
    private final float[] capX = new float[CAP], capY = new float[CAP];
    private final float[] gleam = new float[N+1];
    private final int[] scanColors = new int[N+1];
    private static final double RAD = Math.PI / 180;
    private final float[] initialX = new float[ARC+1], initialY = new float[ARC+1];
    private final float[] exposures = new float[10], lags = new float[10];
    private final float[] x = new float[N+1], y = new float[N+1];
    private final float[] weights = new float[N+1], width = new float[N+1];
    private final float[] xy = new float[SECTIONS*ROWS*2];
    private final Paint bounce = new Paint(Paint.ANTI_ALIAS_FLAG);
    // Denser near the two turning points where an almost edge-on orbit folds back.
    private final float[] poleX = new float[N+1], poleY = new float[N+1];
    private final Paint latitude = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Matrix latitudeTransform = new Matrix();
    private final Shader latitudeLight = new LinearGradient(0,-1,0,1,
            0x8834fd61,IslandGlyph.GREEN,Shader.TileMode.CLAMP);
    private final int[] colors = new int[SECTIONS*ROWS];
    private final short[] order = new short[(SECTIONS-1)*SEGMENT];
    private final short[] drawable = new short[order.length];
    private final short[] cornerOrder = new short[(ARC + 2*CAP)*SEGMENT - 6];
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    IslandOrbit() {
        paint.setColor(Color.WHITE);
        latitude.setStyle(Paint.Style.STROKE);
        latitude.setStrokeWidth(3.3f);
        latitude.setShader(latitudeLight);
        bounce.setShader(new RadialGradient(0,0,95,new int[]{0xff071f0d,0xff0a2e12,0xff0a3513,0xff000000},
                new float[]{0,.66f,.83f,1}, Shader.TileMode.CLAMP));
        for (int i = 0; i <= N; i++) {
            float u = i / (float)N;
            double theta = Math.PI * u*u*(3-2*u);
            poleX[i] = (float)Math.cos(theta);
            poleY[i] = i == N ? 0 : (float)Math.sin(theta);
        }
        for (int i = 0; i <= ARC; i++) {
            float u = i / (float)ARC;
            float turn = clamp((u-.105f)/.79f);
            // Start on the two straight shoulders and the cubic of the resting corner.
            float v = 1-turn;
            initialX[i] = -84.6f + 3*v*turn*turn*15.4f + turn*turn*turn*37.6f
                    + 8*clamp((u-.895f)/.105f);
            initialY[i] = -85.5f + 3*v*v*turn*16.5f + v*v*v*38.5f
                    + 9*clamp((.105f-u)/.105f);
        }
        for (int i = 0; i < CAP; i++) {
            double theta = Math.PI*(i+1)/(2*CAP);
            capX[i] = (float)Math.cos(theta);
            capY[i] = (float)Math.sin(theta);
        }
        int dest = 0;
        for (int i = 0; i < SECTIONS-1; i++) {
            for (int r = 0; r < ROWS - 1; r++) {
                int a = i*ROWS+r, b = a+ROWS;
                order[dest++] = (short)a;
                order[dest++] = (short)b;
                order[dest++] = (short)(a+1);
                order[dest++] = (short)(a+1);
                order[dest++] = (short)b;
                order[dest++] = (short)(b+1);
            }
        }
        // At the tip of each cap the two core vertices meet. Omit the
        // collapsed centre triangle but retain the translucent annulus.
        int target = 0, end = (ARC + 2*CAP)*SEGMENT;
        for (int k = 0; k < end; k += 3) {
            if (k == 6 || k == end-9) continue;
            System.arraycopy(order,k,cornerOrder,target,3);
            target += 3;
        }
    }

    private final Plane upright = new Plane(), transverse = new Plane();

    // During a long acquisition the same two rims keep turning. Resolve the
    // current planes toward a circle only when the view receives a result.
    private float drift, land, gather, clock, brake, accent;
    private static final float ORIGIN = IslandMotion.TURN_MS
            + (IslandMotion.CRUISE-IslandMotion.WAIT)/IslandMotion.FRAMES_PER_MS;
    // 360 substeps per millisecond cover 60, 90, 120, 144 and 240 Hz.
    // Reduce the time first so rounding never grows with the scan duration.
    private static final int TICKS_PER_MS = 360;
    private static final double RADIANS_PER_MS = Math.PI*2 / IslandMotion.CYCLE_MS;

    private final class Plane {
        float x, y, radius, axis, depth, c, s, tilt;

        void project(float t, boolean across, float tiltTrail, float delay) {
            if (drift < 1) {
                tilt = sample(across ? PITCH_B : PITCH_A,t);
                radius = sample(across ? R_B : R_A,t);
                x = sample(across ? X_B : X_A,t);
                y = sample(across ? Y_B : Y_A,t);
                axis = sample(across ? FLAT_B : FLAT_A,t) * (1-tiltTrail);
            }
            if (drift > 0) {
                // The major axis precesses while the signed minor axis passes
                // through zero. It can turn edge-on without bouncing backwards.
                double a = RADIANS_PER_MS * (clock - delay);
                double p = Math.sin(3*a);
                double q = Math.sin(5*a);
                double roll = a - .24*Math.sin(2*a);
                float live = (float)(roll/RAD + (across ? -19 - 23*p - 9*q : 111 + 20*p + 7*q));
                float depthAxis = across ? -.67f * (float)Math.sin(2*a+.59+.5*p)
                        : -.95f * (float)Math.sin(2*a+.05+.17*Math.sin(a));
                float offsetX = (float)(across ? 4*Math.cos(2*a-.4) : 6*Math.sin(2*a+1.46)-2);
                float offsetY = (float)(across ? 5*Math.sin(2*a+1.35) : 3*p+2*Math.cos(2*a));
                float liveRadius = 84.6f + (float)(1.6*Math.sin(2*a+(across ? 1.2 : -1.1)));
                if (drift == 1) {
                    x = offsetX;
                    y = offsetY;
                    radius = liveRadius;
                    axis = depthAxis;
                    tilt = live;
                } else {
                    x = mix(x,offsetX,drift);
                    y = mix(y,offsetY,drift);
                    radius = mix(radius,liveRadius,drift);
                    axis = mix(axis,depthAxis,drift);
                    tilt = mix(tilt,live,drift);
                }
            }
            radius *= 1 + .028f*accent;
            float round = land + (1-land)*gather;
            if (round > 0) {
                x *= 1-round;
                y *= 1-round;
                radius = mix(radius,mix(86,LockGlyph.CIRCLE/IslandSurface.UNIT,gather),round);
                // Before the two arcs close, both planes have positive
                // inclination. Inverting one creates a crossed tip on a reject.
                float target = gather > 0 ? Math.copySign(1,axis) : (across ? 1 : -1);
                axis = mix(axis,target,round);
            }
            depth = (float)Math.sqrt(Math.max(0,1-axis*axis));
            c = (float)Math.cos(tilt*RAD);
            s = (float)Math.sin(tilt*RAD);
        }

        // At each projected crossing only the more distant rim loses light.
        float shadow(float px, float py, float z) {
            float dx = px-x, dy = py-y;
            float u = Math.abs(dx*c + dy*s)/radius;
            if (u >= 1.14f) return 0;
            float v = -dx*s+dy*c;
            float b = (float)Math.sqrt(Math.max(0,1-u*u));
            float h = radius*axis*b;
            float shadow = Math.max((1-ease(2,16,Math.abs(v-h)))*ease(.04f,.55f,b*depth-z),
                    (1-ease(2,16,Math.abs(v+h)))*ease(.04f,.55f,-b*depth-z));
            return shadow*(1-ease(1,1.14f,u));
        }
    }

    private static float cornerSeparation(float frame) {
        return ease(63.5f,65.85f,frame)*(1-ease(65.99f,SEALED,frame));
    }

    // A corner has the same pose in all exposure samples. Keeping the
    // projection separate also lets the scan and the turn share one path.
    private final float[] projectedX = new float[4*(ARC+1)], projectedY = new float[4*(ARC+1)];
    private final float[] thickness = new float[4*(ARC+1)], gloss = new float[4*(ARC+1)];

    private void projectCorners(float frame, IslandScan scan) {
        float rotate = ease(62,66.7f,frame);
        float iris = 1 - .04f*rotate;
        float reach = .61f*rotate*38;
        for (int corner = 0; corner < 4; corner++) {
            int sign = (corner & 1) == 0 ? 1 : -1;
            for (int i = 0; i <= ARC; i++) {
                float u = i/(float)ARC;
                float a = (initialX[i]*iris + reach*u*u)*sign;
                float b = (initialY[i]*iris + reach*(1-u)*(1-u))*sign;
                float px = corner < 2 ? a : -b, py = corner < 2 ? b : a;
                int k = corner*(ARC+1)+i;
                if (scan.active()) {
                    scan.project(px,py);
                    projectedX[k] = scan.projectedX;
                    projectedY[k] = scan.projectedY;
                    thickness[k] = scan.thickness();
                    gloss[k] = scan.reflection();
                } else {
                    projectedX[k] = px;
                    projectedY[k] = py;
                }
            }
        }
    }

    void draw(Canvas canvas, float frame, float age, float shell, IslandScan scan, float reveal, float arrest) {
        gather = arrest;
        drift = ease(68.15f,IslandMotion.CRUISE,frame);
        // Integrate the deceleration instead of scaling the absolute angle.
        // Both position and speed are preserved on the first result frame.
        float stop = clamp((shell-IslandMotion.WAIT)/(IslandMotion.SIGN-IslandMotion.WAIT));
        brake = stop*stop*(3-2*stop);
        float delayed = IslandMotion.RESOLVE_MS*stop*stop*stop*(1-.5f*stop);
        delayed += Math.max(0,shell-IslandMotion.SIGN)*IslandMotion.WRITE_MS
                / (IslandMotion.CONFIRMED-IslandMotion.SIGN);
        float withinCycle = (age-delayed) % IslandMotion.CYCLE_MS;
        clock = Math.round(withinCycle*TICKS_PER_MS)/(float)TICKS_PER_MS - ORIGIN;
        land = ease(65.75f,84.7f,shell);
        accent = ease(62,66.6f,shell)*(1-ease(66.6f,75,shell));
        if (gather > 0 && frame < SEALED)
            frame = mix(frame,SEALED,gather);

        if (frame < SEALED) projectCorners(frame,scan);
        float moving = ease(62.2f,66.75f,frame);
        float mesh = ease(67.5f,70.2f,frame)*(1-ease(73,82,frame))*(1-gather);
        if (mesh > 0) {
            float illumination = ease(69.15f,73,frame)*(1-ease(73,83,frame))*(1-gather);
            illumination *= .76f + .19f*(float)Math.cos(clock*RADIANS_PER_MS*3);
            bounce.setAlpha(Math.round(255 * illumination));
            canvas.drawCircle(0,0,95,bounce);
            upright.project(frame-67,false,0,0);
            transverse.project(frame-67,true,0,0);
            weave(canvas,upright,mesh);
            weave(canvas,transverse,mesh);
        }
        float spread = ease(68,74,frame) * (1 - ease(75,81,frame));
        float release = 1 - ease(76,85,frame);
        // The longer exposure is confined to the crossing. Leave the central opening dark.
        float split = cornerSeparation(frame);
        float span = (1.63f + 2.48f*spread) * moving * (1-.92f*split);
        // The rear tips fold in before the front. This keeps the reflection
        // moving while the two sets of corner coordinates converge.
        float fold = ease(66.48f,67.61f,frame)*(1-ease(67.93f,69.04f,frame));
        int last = prepareExposures(frame,spread,moving,release,split,fold);
        for (int i = last; i >= 0; i--) {
            float strength = exposures[i];
            if (i > 0) strength *= (1-gather);
            if (strength < .002f) continue;
            float lag = lags[i];
            float time = frame - lag*span;
            float delay = lag*span*19.5f*(1-.89f*brake);
            upright.project(time-67,false,lag*fold*.246f,delay);
            transverse.project(time-67,true,lag*fold*.275f,delay);
            emit(canvas,frame,time,false,lag,scan,reveal*strength*(1-ease(76.1f,83,frame))*(1-gather));
            emit(canvas,frame,time,true,lag,scan,reveal*strength);
        }
    }

    private int prepareExposures(float frame, float spread, float moving, float release,
            float split, float fold) {
        exposures[0] = 1;
        float show = ease(63.32f,64.05f,frame);
        if (show == 0 || release == 0) return 0;
        float rimLight = .138f+.237f*ease(64.45f,66.1f,frame);
        for (int i = 1; i <= 9; i++) {
            float lag = lags[i] = i/9f;
            float strength = (.364f + .14f*spread) * (1-lag*.8f) * moving * release;
            float rim = ease(.47f,.86f,lag);
            exposures[i] = mix(strength,rimLight*rim,split) * (1+.16f*fold) * show;
        }
        // Adjacent samples largely overlap before the planes separate.
        // Combine pairs at their weighted time, leaving the leading edge
        // and the back of the shutter in place. Restore all samples on tilt.
        float merge = 1 - ease(66.76f,67.83f,frame);
        if (merge > 0) {
            for (int i = 1; i < 9; i += 2) {
                float a = exposures[i], b = exposures[i+1];
                if (a+b < .002f) continue;
                lags[i] += merge*b/(9*(a+b));
                exposures[i] += merge*b*(1-.78f*a);
                exposures[i+1] *= 1-merge;
            }
        }
        return exposures.length-1;
    }

    private void emit(Canvas canvas, float frame, float f, boolean across, float lag, IslandScan scan, float opacity) {
        if (opacity <= 0) return;
        float t = f - 67;
        Plane plane = across ? transverse : upright;
        Plane other = across ? upright : transverse;
        float axis = plane.axis, radius = plane.radius, c = plane.c, s = plane.s;
        float depthShade = (1-gather)*.54f*ease(66.1f,68,frame)*(1-ease(79.7f,81.7f,frame));
        float gleamAt = ease(62.7f,66.8f,frame);
        float gleamStrength = lag == 0 ? ease(62,63.8f,frame)*(1-ease(65.5f,67.4f,frame)) : 0;
        float glint = lag == 0 ? ease(66,68,frame)*(1-ease(79.4f,82,frame)) : 0;
        // Rotate earlier exposures in depth, but let a single moving front close
        // both halves. A delayed corner must never cut through a closed orbit.
        float travel = ease(63.55f,67.36f,frame);
        float shade = (1-gather)*ease(64,68,f)*(1-ease(81,85,f));
        float join = ease(65.51f,SEALED,frame);
        float taper = (1-gather)*ease(64.25f,66.55f,frame)*(1-ease(SEALED,68.53f,frame));
        boolean closed = frame >= SEALED;
        // The foreground stays fully sampled. The softer trailing rims
        // reuse every second pole, including both exact endpoints.
        int steps = closed && lag == 0 ? N : ARC;
        int stride = N / steps;
        float start = mix(across ? -57 : 126,across ? -69 : 110,join)*(float)RAD;
        float step = mix(across ? 91 : 109,180,join)*(float)RAD/steps;
        float ca = (float)Math.cos(start), sa = (float)Math.sin(start);
        float cs = (float)Math.cos(step), ss = (float)Math.sin(step);
        // As the rear rim disappears, carry its light onto the front stroke.
        float intensity = opacity * mix(sample(LUMA,t),1,land*(.46f+.54f*ease(77,82,f)));
        if (lag > 0) {
            intensity *= 1 - .42f*ease(75,77,f)*(1-ease(78,79,f));
        }
        // Separate the two rims before the corners release their tips.
        float split = cornerSeparation(frame);
        float fringe = split * (.053f - .26f*lag);
        float falloff = 1 - .08f*split;
        float depth = plane.depth;
        float cross = ease(70,73,f)*(1-ease(75,77,f));
        float dim = 1 - .21f*ease(74,76,f)*(1-ease(78,80,f));
        float body = 1 - .18f*ease(68,71,f)*(1-ease(78,80,f)) + .085f*accent;
        float cap = mix(5.25f,5.85f,ease(80,85,f)) * (1-.39f*lag);
        float sweepMix = ease(75,77,f)*(1-ease(78,80,f));
        float returning = ease(78.8f,80.25f,f);
        float edgeLight = ease(78,80,f)*(1-ease(80,83,f));
        float far = .51f*ease(66,68,f)*(1-ease(68,70,f));
        int tint = blend(IslandGlyph.SILVER,IslandGlyph.GREEN,ease(63.1f,66.6f,f+lag*1.55f));
        if (gather > 0) {
            tint = blend(tint,Color.WHITE,gather);
            intensity = mix(intensity,opacity,gather);
            cap = mix(cap,LockGlyph.CIRCLE_WIDTH/(2*IslandSurface.UNIT),gather);
            far *= 1-gather;
            dim = mix(dim,1,gather);
            body = mix(body,1,gather);
            glint *= 1-gather;
        }
        float faceOn = Math.abs(axis);
        float sideLight = ease(.025f,.15f,faceOn);
        for (int half = 0; half < 2; half++) {
            int startIndex = ((across ? 2 : 0)+half)*(ARC+1);
            float sign = half == 0 ? 1 : -1;
            float a = ca*sign, b = sa*sign;
            for (int i = 0; i <= steps; i++) {
                if (closed) {
                    a = sign*poleX[i*stride];
                    b = sign*poleY[i*stride];
                }
                float px = radius*(a*c-b*s*axis)+plane.x;
                float py = radius*(a*s+b*c*axis)+plane.y;
                float u = i/(float)steps;
                float edge = across ? 1-u : u;
                if (closed) {
                    x[i] = px;
                    y[i] = py;
                } else {
                    float baseX = projectedX[startIndex+i];
                    float baseY = projectedY[startIndex+i];
                    float fan = 1 + fringe*(.39f+.61f*edge) + .018f*split;
                    x[i] = mix(baseX,px,travel)*fan;
                    y[i] = mix(baseY,py,travel)*fan;
                    // A slight oblique projection keeps opposite corners on the same plane.
                    x[i] -= split*(3.2f + .065f*y[i]);
                    y[i] += split*(2.3f - .083f*x[i]);
                }
                // Thin edges in depth, long highlights around the two tangent points.
                float z = b * depth * sideLight;
                float highlight = a*a;
                float facing = clamp(.48f + .5f*highlight + .31f*z + .1f*a);
                float light = mix(1, .112f + .888f*facing*facing,shade);
                if (across) light *= dim;
                if (!across && f > 75) {
                    float sweep = clamp(.56f + .45f*(c*a-s*b*axis) - .42f*(s*a+c*b*axis));
                    light = mix(light,.34f+.66f*sweep,sweepMix);
                }
                float thin = 1 - shade*(.40f*z*z + .10f*cross);
                float near = Math.max(0,z);
                if (drift > 0) {
                    // The leading surface catches a narrow reflection. The
                    // underside stays translucent even when the two rims cross.
                    float volume = drift*(1-gather)*(1-land);
                    light *= 1 + volume*(.10f*near - .34f*Math.max(0,-z));
                    thin += volume * (.085f*near - .16f*Math.max(0,-z));
                }

                if (across && f > 79) {
                    // Light travels around the lower edge as the narrow ring turns towards us.
                    light = mix(light, .80f+.19f*highlight,edgeLight);
                }
                if (across && f < 70) {
                    // The far half crosses behind the foreground ring before the planes overlap.
                    light *= 1 - far*(.5f+.5f*b);
                }
                if (!across && f > 78) {
                    light = mix(light, .53f+.34f*highlight, returning);
                }
                if (depthShade > 0 && lag < .56f) light *= 1 - depthShade*other.shadow(x[i],y[i],z);
                // A reflection travels along the rim towards the tips, then catches
                // the outer edges of the two tilted planes.
                float reflection = gleamStrength > 0 ? 1 - ease(0,.30f,Math.abs(edge-gleamAt)) : 0;
                gleam[i] = .54f*gleamStrength*reflection + .33f*glint*highlight*highlight;
                float tip = 0;
                if (taper > 0) {
                    // After the join, measure distance from the original tip by angle
                    // so re-sampling at the poles cannot shift the migrating shadow.
                    float distance = closed ? Math.abs(b*ca-a*sa) : (float)Math.PI*Math.min(u,1-u);
                    tip = taper * (1 - ease(0,.57f,distance));
                }
                width[i] = cap * thin * falloff * (1-.34f*tip);
                if (scan.active()) {
                    width[i] *= thickness[startIndex+i];
                    scanColors[i] = blend(tint,0xffeff8ff,gloss[startIndex+i]);
                }
                weights[i] = clamp(intensity*light*body*(1-tip));
                if (closed) {
                    projectSection(i,tint,lag,c,s,axis,radius,a,b);
                } else {
                    float next = a*cs-b*ss;
                    b = a*ss+b*cs;
                    a = next;
                }
            }
            if (closed) drawEllipse(canvas,radius,axis,steps);
            else drawArc(canvas,tint,1-join,lag,scan.active(),frame <= 65);
        }
    }

    // Rear meridians are visible briefly through the crossing. Tilt the whole
    // family together in space, so their intersections travel with the foreground.
    private void weave(Canvas canvas, Plane plane, float amount) {
        int saved = canvas.save();
        // Parallels share the projected axis of their own parent, including
        // when the foreground plane turns edge-on. Bias light to its near side.
        canvas.rotate(plane.tilt);
        float pitch = plane.axis*.55f;
        float cp = (float)Math.sqrt(1-pitch*pitch);
        float energy = amount * (1-.66f*Math.abs(plane.axis)) * (1-land);
        for (int j = -5; j <= 5; j++) {
            float theta = j*.215f;
            float radius = 83*(float)Math.cos(theta);
            float y = cp*83*(float)Math.sin(theta);
            float h = Math.max(.06f,Math.abs(pitch)*radius);
            latitudeTransform.setScale(1,Math.copySign(h,pitch));
            latitudeTransform.postTranslate(0,y);
            latitudeLight.setLocalMatrix(latitudeTransform);
            float taper = 1 - .7f*ease(2,5,Math.abs(j));
            latitude.setAlpha(Math.round(255*.084f*energy*taper));
            canvas.drawOval(-radius,y-h,radius,y+h,latitude);
        }
        canvas.restoreToCount(saved);
    }

    // Analytic ellipse normal. Clip the inward rail at the medial axis so the
    // triangles never turn inside out at either end of a near edge-on orbit.
    private void projectSection(int i, int tint, float lag, float c, float s,
            float axis, float radius, float a, float b) {
        float ax = Math.max(.005f,Math.abs(axis))*a;
        float ay = Math.copySign(1,axis)*b;
        float length = (float)Math.sqrt(ax*ax+ay*ay);
        section(i,i,tint,lag,(ax*c-ay*s)/length,(ax*s+ay*c)/length,
                0,0,radius*Math.abs(axis)*length);
    }

    private void drawArc(Canvas canvas, int color, float ends, float lag, boolean searching, boolean separate) {
        for (int i = 0; i <= ARC; i++) {
            int prev = Math.max(i-1,0), next = Math.min(i+1,ARC);
            float dx = x[next]-x[prev], dy = y[next]-y[prev];
            float norm = 1/(float)Math.sqrt(dx*dx+dy*dy+.00001f);
            section(i,i,searching ? scanColors[i] : color,lag,dy*norm,-dx*norm,0,0,Float.MAX_VALUE);
        }
        // Build each rounded tip into the strip, so translucent ends never
        // double-blend where a round cap meets the straight section.
        for (int i = 0; i <= ARC; i+=ARC) {
            int sign = i == 0 ? -1 : 1;
            float dx = x[i]-x[i-sign], dy = y[i]-y[i-sign];
            float inv = 1/(float)Math.sqrt(dx*dx+dy*dy+.00001f);
            float tx = dx*inv, ty = dy*inv;
            for (int k=0; k<CAP; k++) {
                section(i,i+sign*(k+1),searching ? scanColors[i] : color,lag,ty*sign*capX[k],-tx*sign*capX[k],
                        tx*ends*capY[k],ty*ends*capY[k],Float.MAX_VALUE);
            }
        }
        if (separate) {
            // Once the corners start folding across one another even the
            // remaining triangles can collapse. Filter those poses below.
            submit(canvas,cornerOrder,0,cornerOrder.length);
        } else {
            drawMesh(canvas,0,(ARC + 2*CAP)*SEGMENT);
        }
    }

    private void section(int i, int row, int color, float lag, float nx, float ny,
            float tx, float ty, float inside) {
        float w = width[i], softness = .88f + .86f*lag;
        float edge = w+softness, core = Math.max(0,w-softness);
        float inner = Math.min(edge,inside), solid = Math.min(core,inside);
        int base = (row+CAP)*ROWS, offset = base*2;
        xy[offset] = x[i]+(tx-nx)*inner;
        xy[offset+1] = y[i]+(ty-ny)*inner;
        xy[offset+2] = x[i]+(tx-nx)*solid;
        xy[offset+3] = y[i]+(ty-ny)*solid;
        xy[offset+4] = x[i]+(tx+nx)*core;
        xy[offset+5] = y[i]+(ty+ny)*core;
        xy[offset+6] = x[i]+(tx+nx)*edge;
        xy[offset+7] = y[i]+(ty+ny)*edge;
        int rgb = color & 0xffffff;
        int rim = gleam[i] > 0 ? (blend(color,0xffc8ffdf,gleam[i]) & 0xffffff) : rgb;
        int alpha = Math.round(weights[i]*255);
        colors[base] = rgb | (innerAlpha(alpha,inside,core,edge)<<24);
        colors[base+1] = rgb | (alpha<<24);
        colors[base+2] = rim | (alpha<<24);
        colors[base+3] = rim;
    }

    static int innerAlpha(int alpha, float inside, float core, float edge) {
        // Beyond the solid rail both inner vertices occupy the same point.
        // Extrapolating the feather there can overflow the 8-bit alpha channel.
        if (inside >= edge) return 0;
        if (inside <= core) return alpha;
        return Math.round(alpha*(edge-inside)/(edge-core));
    }

    private void drawEllipse(Canvas canvas, float radius, float axis, int steps) {
        // The minimum radius of curvature of the projected ellipse is b²/a.
        // Only reuse indices when the entire strip, including the soft edge,
        // is well clear of the medial axis. Retain the area test near a pole.
        if (radius * axis * axis > 12) {
            submit(canvas,order,CAP*SEGMENT,steps*SEGMENT);
        } else {
            drawMesh(canvas,CAP*SEGMENT,(CAP+steps)*SEGMENT);
        }
    }

    private void drawMesh(Canvas canvas, int skip, int end) {
        // Clipping inner rails at the major axis can leave three distinct
        // but collinear vertices. Interpolating their colours is undefined.
        int count = 0;
        for (int k = skip; k < end; k += 3) {
            short a = order[k], b = order[k+1], c = order[k+2];
            int m = a*2, n = b*2, p = c*2;
            float cross = (xy[n]-xy[m])*(xy[p+1]-xy[m+1]) - (xy[n+1]-xy[m+1])*(xy[p]-xy[m]);
            if (Math.abs(cross) < MIN_TWICE_AREA) continue;
            drawable[count++] = a;
            drawable[count++] = b;
            drawable[count++] = c;
        }
        if (count > 0) submit(canvas,drawable,0,count);
    }

    private void submit(Canvas canvas, short[] indices, int offset, int count) {
        canvas.drawVertices(Canvas.VertexMode.TRIANGLES,xy.length,xy,0,
                null,0,colors,0,indices,offset,count,paint);
    }
}
