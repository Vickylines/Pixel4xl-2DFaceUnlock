package com.yusd.pixel2dface;

import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Shader;

/** One alpha profile shared by all samples. Positions, size and radiance are
 * continuous. The whole field records as one draw rather than two per point. */
final class HaloPoints {
    private static final int TILE = 32;
    private final float[] vertices, uv;
    private final int[] colors;
    private final short[] indices;
    private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private int used;

    HaloPoints(int capacity) {
        vertices = new float[capacity*8];
        uv = new float[capacity*8];
        colors = new int[capacity*4];
        indices = new short[capacity*6];
        for (int i=0; i<capacity; i++) {
            int v = 4*i, t = 6*i;
            indices[t] = (short)v;
            indices[t+1] = (short)(v+1);
            indices[t+2] = (short)(v+2);
            indices[t+3] = (short)(v+2);
            indices[t+4] = (short)(v+1);
            indices[t+5] = (short)(v+3);
            quad(uv,8*i,0,0,TILE,TILE);
        }
        int[] pixels = new int[TILE*TILE];
        for (int j=0; j<TILE; j++) {
            for (int i=0; i<TILE; i++) {
                float d = (float)Math.hypot(i+.5f-TILE*.5f,j+.5f-TILE*.5f)*5.2f/TILE;
                float a = .225f*(1-FocusMotion.ease(1.56f,2.58f,d))
                        + .697f*(1-FocusMotion.ease(.54f,1.34f,d));
                pixels[j*TILE+i] = Color.argb(Math.round(a*255),255,255,255);
            }
        }
        Bitmap dot = Bitmap.createBitmap(pixels,TILE,TILE,Bitmap.Config.ARGB_8888);
        paint.setShader(new BitmapShader(dot,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP));
        paint.setColor(Color.WHITE);
    }

    void add(float x, float y, float r, int tint, float light) {
        float edge = 2.6f*r;
        quad(vertices,8*used,x-edge,y-edge,x+edge,y+edge);
        int color = (tint&0xffffff) | Math.min(255,Math.round(255*light))<<24;
        int i = used*4;
        colors[i] = colors[i+1] = colors[i+2] = colors[i+3] = color;
        used++;
    }

    void draw(Canvas c) {
        if (used > 0) c.drawVertices(Canvas.VertexMode.TRIANGLES,used*8,vertices,0,uv,0,
                colors,0,indices,0,used*6,paint);
        used = 0;
    }

    private static void quad(float[] arr, int i, float l, float t, float r, float b) {
        arr[i] = arr[i+4] = l;
        arr[i+1] = arr[i+3] = t;
        arr[i+2] = arr[i+6] = r;
        arr[i+5] = arr[i+7] = b;
    }
}
