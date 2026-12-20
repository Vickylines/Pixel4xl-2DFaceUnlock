package com.yusd.pixel2dface;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;

/** One opaque surface throughout the presentation. Dimensions are density independent. */
final class IslandSurface {
    static final float TOP = -39.5f;
    static final float EXPANDED = 80f;
    static final float UNIT = EXPANDED / 380;
    // Nested silhouettes describe a Gaussian shutter in the direction of
    // travel. The upper edge stays pinned while the lower lip moves fastest.
    private static final int EXTENT = 12;
    private static final float STEP = .23f;
    private static final int[] OPACITY = exposureWeights();

    private static int[] exposureWeights() {
        int[] weights = new int[2*EXTENT+1];
        double area = 0;
        for (int j=0; j<weights.length; j++) {
            float z = (j-EXTENT)*STEP;
            double weight = Math.exp(-.5*z*z);
            area += weight;
            // Porter-Duff source-over accumulates coverage from outside in.
            weights[j] = (int)Math.round(255*weight/area);
        }
        return weights;
    }

    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint feather = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path outline = new Path();

    IslandSurface() {
        fill.setColor(Color.BLACK);
        fill.setShadowLayer(2.4f, 0, 1.1f, 0x38000000);
        edge.setStyle(Paint.Style.STROKE);
        edge.setStrokeWidth(.55f);
        edge.setColor(0x27ffffff);
    }

    void draw(Canvas canvas, float width, float height, float centerY, float radius) {
        buildOutline(width,height,centerY,radius);
        canvas.drawPath(outline,fill);
        canvas.drawPath(outline,edge);
    }

    void drawIsland(Canvas canvas, float width, float height, float centerY, float radius, float travel) {
        // Integrate a short exposure of the moving boundary. All samples share
        // the anchor; the centre stays opaque. No cached frame can trail a retry.
        float sigma = Math.min((height-96*UNIT)/(EXTENT*STEP), travel*UNIT*.391f);
        if (sigma < .04f) {
            buildOutline(width,height,centerY,radius);
            canvas.drawPath(outline,fill);
            return;
        }
        for (int i = OPACITY.length-1; i >= 0; i--) {
            if (OPACITY[i] == 0) continue;
            float dy = (i-EXTENT)*STEP*sigma;
            buildOutline(width + dy*(53f/293),height + dy,
                    centerY + dy*(.5f-9f/293),radius + dy*(69f/293));
            if (i == 0) {
                canvas.drawPath(outline,fill);
            } else {
                feather.setAlpha(OPACITY[i]);
                canvas.drawPath(outline,feather);
            }
        }
    }

    private void buildOutline(float width, float height, float centerY, float radius) {
        float x = width * .5f, t = centerY - height * .5f, b = centerY + height * .5f;
        float r = Math.min(radius, Math.min(x, height * .5f));
        float k = .5523f + .12f * FocusMotion.clamp((height * .5f - r) / 12f);
        float d = (1 - k) * r;
        outline.rewind();
        outline.moveTo(-x+r, t);
        outline.lineTo(x-r, t);
        outline.cubicTo(x-d,t, x,t+d, x,t+r);
        outline.lineTo(x,b-r);
        outline.cubicTo(x,b-d, x-d,b, x-r,b);
        outline.lineTo(-x+r,b);
        outline.cubicTo(-x+d,b, -x,b-d, -x,b-r);
        outline.lineTo(-x,t+r);
        outline.cubicTo(-x,t+d, -x+d,t, -x+r,t);
        outline.close();
    }

}
