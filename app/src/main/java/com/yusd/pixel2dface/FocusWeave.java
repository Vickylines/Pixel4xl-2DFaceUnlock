package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.mix;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;

/**
 * Project a twisting closed strip. The back span is drawn first, so the
 * foreground can cross it without winding changes, stencil masks or layers.
 */
final class FocusWeave {
    private static final int STEPS = 120, RAILS = 12;
    // The lighting depends only on incidence. Reuse the same material as the
    // strip rotates, including the narrow highlight that runs down its edge.
    private static final int ANGLES = 512;
    private static final int[] MATERIAL = new int[ANGLES*RAILS], ANGLE = new int[STEPS];
    private static final float[] COS = new float[STEPS], SIN = new float[STEPS];
    private static final short[] INDEX = new short[STEPS*(RAILS-1)*6];

    static {
        int k = 0;
        for (int i=0; i<STEPS; i++) {
            double a = 2*Math.PI*i/STEPS;
            // Densify around the end that rolls through the plane of the screen.
            a += .62*Math.sin(a);
            ANGLE[i] = (int)(a*(ANGLES/(2*Math.PI))+.5);
            COS[i] = (float)Math.cos(a);
            SIN[i] = (float)Math.sin(a);
            // Back first, then the two ends of the front span towards its crown.
            int front = i-STEPS/2;
            int span = front < 0 ? i+STEPS/2 : (front%2 == 0 ? front/2 : (STEPS-1-front)/2);
            for (int j=0; j<RAILS-1; j++) {
                short x = (short)(span*RAILS+j);
                short y = (short)(((span+1)%STEPS)*RAILS+j);
                INDEX[k++] = x;
                INDEX[k++] = y;
                INDEX[k++] = (short)(y+1);
                INDEX[k++] = x;
                INDEX[k++] = (short)(y+1);
                INDEX[k++] = (short)(x+1);
            }
        }
        for (int i=0; i<ANGLES; i++) {
            double a = 2*Math.PI*i/ANGLES;
            sampleMaterial(i*RAILS,(float)Math.cos(a),(float)Math.sin(a));
        }
    }

    private static void sampleMaterial(int k, float light, float flank) {
        float warmth = .5f-.5f*light;
        int body = warmth < .5f ? tint(0xff44bfff,0xff694cf5,2*warmth)
                : tint(0xff694cf5,0xffff759f,2*warmth-1);
        int dark = tint(0xff20167d,0xff852062,warmth);
        float spec = .5f+.5f*flank;
        float flash = ease(.70f,.98f,.71f*flank-.704f*light);
        int pale = tint(body,0xfffffbff,.42f+.49f*spec);
        int inner = tint(body,pale,.15f+.4f*spec);
        MATERIAL[k+1] = pale;
        MATERIAL[k+2] = MATERIAL[k+4] = inner;
        MATERIAL[k+3] = tint(inner,0xfff5faff,.70f*flash);
        MATERIAL[k+5] = MATERIAL[k+9] = body;
        MATERIAL[k+6] = tint(body,dark,.4f-.3f*flank);
        MATERIAL[k+7] = dark;
        MATERIAL[k+8] = tint(dark,body,.58f+.36f*spec);
        MATERIAL[k+10] = tint(body,0xffeefbff,.9f-.54f*spec);
        // The outermost vertices stay transparent for coverage antialiasing.
    }

    private static int tint(int from, int to, float fraction) {
        int t = (int)(256*fraction+.5f);
        return interpolate(from,to,t);
    }

    // Two lanes for red and blue, with a one-byte guard between them.
    private static int interpolate(int from, int to, int t) {
        int rb = (from&0xff00ff)*(256-t)+(to&0xff00ff)*t+0x800080;
        int g = (from&0xff00)*(256-t)+(to&0xff00)*t+0x8000;
        return 0xff000000 | ((rb>>>8)&0xff00ff) | ((g>>>8)&0xff00);
    }

    private final float[] xy = new float[STEPS*RAILS*2];
    private final int[] ink = new int[STEPS*RAILS];
    private final Paint paint = new Paint();

    FocusWeave() { paint.setColor(Color.WHITE); }

    void draw(Canvas canvas, float turn, float open, float radius, float width, int tone) {
        float bow = ease(.078f,.365f,turn)*(1-ease(.635f,.92f,turn));
        float bend = bow*ease(0,.55f,open);
        float span = mix(radius,27.1f,bend);
        float lift = radius*(1-bend), twist = 28.2f*bend;
        float shade = ease(0,.69f,open);
        double a = 2*Math.PI*(turn-.48f);
        float ux = (float)Math.cos(a), uy = (float)Math.sin(a);
        int rotation = Math.round(ANGLES*(turn-.48f));
        float end = Math.abs(twist-lift), round = 1-ease(0,16,end);
        int wash = Math.round(256*(1-shade));
        for (int i=0; i<STEPS; i++) {
            float c = COS[i], s = SIN[i];
            float x = span*c, y = s*(lift+twist*c);
            // Differentiate the projected spine; taper near a foreshortened turn.
            float dx = -span*s, dy = lift*c + twist*(c*c-s*s);
            // Look through the rounded end of the strip as its tangent turns
            // edge-on. Project the missing width along the viewing direction
            // instead of flipping the strip normal when dy changes sign.
            float tip = c < 0 ? (1-ease(0,.64f,Math.abs(s)))*round : 0;
            float depth = 6.5f*tip;
            float speed = (float)Math.sqrt(dx*dx+dy*dy+depth*depth);
            float nx = dy/speed, ny = -dx/speed;
            float light = c*ux+s*uy, flank = s*ux-c*uy;
            float broad = light*light;
            float half = mix(width*.5f,3.05f+2.83f*broad+.6f*s,open);
            half *= mix(.70f,1,ease(0,17,speed));
            if (tip > 0) x -= half*(1-end/(float)Math.sqrt(end*end+depth*depth))*depth/speed;
            int k = i*RAILS;
            int material = ((ANGLE[i]-rotation)&(ANGLES-1))*RAILS;
            System.arraycopy(MATERIAL,material,ink,k,RAILS);
            // Darken only the portion in shadow behind the crossing.
            if (s < 0 && Math.abs(y)<6.75f)
                shade(k,0xff120e32,Math.round(184*bend*(1-ease(0,6.75f,Math.abs(y)))*ease(.22f,.64f,-s)));
            if (tip>0) shade(k,MATERIAL[material+5],Math.round(192*tip));
            if (wash>0) shade(k,tone,wash);
            float edge = Math.min(.22f,half*.15f);
            rail(k,x,y,nx,ny,-half-edge);
            rail(k+1,x,y,nx,ny,-half+edge);
            rail(k+2,x,y,nx,ny,-half*.77f);
            rail(k+3,x,y,nx,ny,-half*.65f);
            rail(k+4,x,y,nx,ny,-half*.56f);
            rail(k+5,x,y,nx,ny,-half*.35f);
            rail(k+6,x,y,nx,ny,half*(.05f+.19f*flank));
            rail(k+7,x,y,nx,ny,half*.49f);
            rail(k+8,x,y,nx,ny,half*.7f);
            rail(k+9,x,y,nx,ny,half*.83f);
            rail(k+10,x,y,nx,ny,half-edge);
            rail(k+11,x,y,nx,ny,half+edge);
        }
        int save = canvas.save();
        canvas.rotate(-47+94*ease(.075f,.92f,turn));
        canvas.drawVertices(Canvas.VertexMode.TRIANGLES,xy.length,xy,0,
                null,0,ink,0,INDEX,0,INDEX.length,paint);
        canvas.restoreToCount(save);
    }

    private void shade(int k, int color, int weight) {
        for (int j=k+1; j<k+RAILS-1; j++) ink[j] = interpolate(ink[j],color,weight);
    }

    private void rail(int i, float x, float y, float nx, float ny, float offset) {
        xy[i*2] = x + nx*offset;
        xy[i*2+1] = y + ny*offset;
    }
}
