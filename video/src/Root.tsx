import React from "react";
import { Composition } from "remotion";
import { PulseShort } from "./compositions/PulseShort";
import { PulseTrailer } from "./compositions/PulseTrailer";
import { PulseStory, PulseStoryVertical } from "./compositions/PulseStory";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="PulseStory"
        component={PulseStory}
        durationInFrames={1470}
        fps={60}
        width={1920}
        height={1080}
      />
      <Composition
        id="PulseStoryVertical"
        component={PulseStoryVertical}
        durationInFrames={1470}
        fps={60}
        width={1080}
        height={1920}
      />
      <Composition
        id="PulseShort"
        component={PulseShort}
        durationInFrames={1200}
        fps={60}
        width={1080}
        height={1920}
      />
      <Composition
        id="PulseTrailer"
        component={PulseTrailer}
        durationInFrames={2160}
        fps={60}
        width={1920}
        height={1080}
      />
    </>
  );
};
