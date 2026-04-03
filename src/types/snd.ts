export interface SndSound {
  group: number;
  sound: number;
  /** Byte offset of the raw WAV data within the SND file */
  dataOffset: number;
  dataLength: number;
}

export interface SndFile {
  sounds: SndSound[];
}
