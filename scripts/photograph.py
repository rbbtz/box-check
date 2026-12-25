"""Photographs the drawn labels: tilt, camera angle, uneven light, blur and grain."""
import cv2, numpy as np, json, os, glob
rng=np.random.default_rng(5);os.makedirs("shot",exist_ok=True)
LV={"easy":(4,.04,.6,4,1.0),"hard":(14,.10,1.2,9,.72),"worst":(26,.17,2.1,15,.48)}
for f in sorted(glob.glob("lab/*.png")):
    im=cv2.imread(f);h,w=im.shape[:2]
    for lv,(tilt,persp,blur,grain,light) in LV.items():
        W,H=1700,1250;a=np.deg2rad(rng.uniform(.6,1)*tilt*rng.choice([-1,1]));s=1.25
        c=np.array([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]])*s
        if abs(a)>.3:c*=.86
        R=np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]);c=c@R.T+[W/2,H/2]
        k=int(rng.integers(4));c[k]+= (np.array([W/2,H/2])-c[k])*persp;c[(k+1)%4]+=(np.array([W/2,H/2])-c[(k+1)%4])*persp*.7
        M=cv2.getPerspectiveTransform(np.float32([[0,0],[w,0],[w,h],[0,h]]),np.float32(c))
        bg=np.full((H,W,3),(96,122,150),np.uint8);bg[::9]=(88,113,141)
        o=cv2.warpPerspective(im,M,(W,H),flags=cv2.INTER_AREA,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0));m=cv2.warpPerspective(np.full((h,w),255,np.uint8),M,(W,H))
        o=np.where(m[...,None]>127,o,bg)
        g=np.linspace(1,1-.35*(1.3-light),W)[None,:,None]*light
        o=cv2.GaussianBlur((o*g).astype(np.float32),(0,0),blur);o=np.clip(o+rng.normal(0,grain,o.shape),0,255).astype(np.uint8)
        cv2.imwrite(f"shot/{os.path.basename(f)[:-4]}_{lv}.jpg",o,[cv2.IMWRITE_JPEG_QUALITY,82])
print(len(os.listdir("shot")))
